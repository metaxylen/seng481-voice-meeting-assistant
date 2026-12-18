"use client";
// The ready page's camera and microphone preview (T-57). `createLobbyPreview` holds all the logic
// and gets its devices injected (tests use fakes); `useLobbyPreview` wires it to the browser.
// The preview never sends or records anything: the video only plays in a local <video>, and the
// mic only feeds an AnalyserNode for the level bars. Join stops every track before the room
// opens its own camera and microphone.

import { useEffect, useState, useSyncExternalStore } from "react";
import { rms, smooth } from "@/lib/levelMeter";
import { classifyCameraError, openCamera, stopStream } from "@/lib/rtc/camera";
import type { CameraError } from "@/lib/rtc/contract";
import { micConstraints } from "@/lib/useHandsFreeMic";

/** idle: off (or never asked) · asking: the browser prompt may be open · on: live · denied: blocked · none: no device · error: busy or failed, try again. */
export type LobbyPhase = "idle" | "asking" | "on" | "denied" | "none" | "error";

export type LobbyState = {
  camera: LobbyPhase;
  mic: LobbyPhase;
  /** What the person chose with the toggles (true until they switch it off). */
  cameraOn: boolean;
  micOn: boolean;
  /** Your own camera, video only, while `camera` is "on". Shown mirrored. */
  videoStream: MediaStream | null;
  /** Blocked or missing: the toggle is disabled and does nothing. */
  cameraLocked: boolean;
  micLocked: boolean;
  /** One calm sentence about a blocked or missing device, or null. */
  note: string | null;
};

export type LobbyMeter = {
  /** Current RMS level, 0 to 1. */
  read(): number;
  close(): void;
};

type Opened = { stream: MediaStream } | { error: CameraError };

export type LobbyDeps = {
  openCamera(): Promise<Opened>;
  openMic(): Promise<Opened>;
  /** An analyser on the mic stream, or null when the browser has no AudioContext. */
  createMeter(stream: MediaStream): LobbyMeter | null;
  /** Calls `fn` about every 50 ms until the returned function is called. */
  every(fn: () => void): () => void;
};

export type LobbyPreview = {
  getState(): LobbyState;
  subscribe(fn: () => void): () => void;
  /** Smoothed display level (0 to 1) on every tick while the mic is on, 0 when it goes off. */
  subscribeLevel(fn: (level: number) => void): () => void;
  /** Opens what is switched on. Called on mount; again after `dispose` (React StrictMode). */
  start(): Promise<void>;
  toggleCamera(): Promise<void>;
  toggleMic(): Promise<void>;
  /** What the room should start with. A blocked or missing device counts as off. */
  choice(): { camera: boolean; mic: boolean };
  /** Stops every track, the analyser and the timer. Safe to call twice. */
  dispose(): void;
};

/** Speech sits around 0.02 to 0.2 RMS; this maps it onto the bars. Below the floor is room noise. */
const METER_GAIN = 6;
const METER_FLOOR = 0.012;
const ATTACK = 0.55;
const RELEASE = 0.12;

const LOCKED: readonly LobbyPhase[] = ["denied", "none"];

function phaseFor(error: CameraError): LobbyPhase {
  if (error.kind === "denied") return "denied";
  if (error.kind === "no_camera" || error.kind === "insecure_context") return "none";
  return "error";
}

function noteFor(state: Pick<LobbyState, "camera" | "mic">): string | null {
  const cameraGone = LOCKED.includes(state.camera);
  const micGone = LOCKED.includes(state.mic);
  if (cameraGone && micGone) {
    return state.camera === "denied" || state.mic === "denied"
      ? "Camera and microphone are blocked. Allow them in the address bar; you can still join and read along."
      : "No camera or microphone found. You can still join and read along.";
  }
  if (state.camera === "denied") return "Camera blocked. Allow it in the address bar to see yourself; you can still join.";
  if (state.camera === "none") return "No camera found. You can still join and talk.";
  if (state.mic === "denied") return "Microphone blocked. Allow it in the address bar so the room can hear you.";
  if (state.mic === "none") return "No microphone found. You can still join and read along.";
  if (state.camera === "error") return "The camera could not start. It may be in use by another app.";
  if (state.mic === "error") return "The microphone could not start. It may be in use by another app.";
  return null;
}

export function createLobbyPreview(deps: LobbyDeps): LobbyPreview {
  let state: LobbyState = {
    camera: "idle",
    mic: "idle",
    cameraOn: true,
    micOn: true,
    videoStream: null,
    cameraLocked: false,
    micLocked: false,
    note: null,
  };
  const listeners = new Set<() => void>();
  const levelListeners = new Set<(level: number) => void>();
  let micStream: MediaStream | null = null;
  let meter: LobbyMeter | null = null;
  let stopTimer: (() => void) | null = null;
  let level = 0;
  // Bumped whenever a device is switched off or the page goes away: an open that was still
  // pending then stops its stream as soon as it arrives instead of showing it.
  let cameraToken = 0;
  let micToken = 0;

  function set(patch: Partial<LobbyState>): void {
    const next = { ...state, ...patch };
    next.cameraLocked = LOCKED.includes(next.camera);
    next.micLocked = LOCKED.includes(next.mic);
    next.note = noteFor(next);
    state = next;
    for (const fn of listeners) fn();
  }

  function emitLevel(value: number): void {
    level = value;
    for (const fn of levelListeners) fn(value);
  }

  function stopCamera(): void {
    cameraToken += 1;
    stopStream(state.videoStream);
  }

  function stopMic(): void {
    micToken += 1;
    stopTimer?.();
    stopTimer = null;
    meter?.close();
    meter = null;
    stopStream(micStream);
    micStream = null;
    if (level !== 0) emitLevel(0);
  }

  async function startCamera(): Promise<void> {
    const token = ++cameraToken;
    set({ camera: "asking" });
    const result = await deps.openCamera();
    if (token !== cameraToken) {
      if ("stream" in result) stopStream(result.stream);
      return;
    }
    if ("error" in result) set({ camera: phaseFor(result.error), videoStream: null });
    else set({ camera: "on", videoStream: result.stream });
  }

  async function startMic(): Promise<void> {
    const token = ++micToken;
    set({ mic: "asking" });
    const result = await deps.openMic();
    if (token !== micToken) {
      if ("stream" in result) stopStream(result.stream);
      return;
    }
    if ("error" in result) {
      set({ mic: phaseFor(result.error) });
      return;
    }
    micStream = result.stream;
    meter = deps.createMeter(result.stream);
    const current = meter;
    if (current) {
      stopTimer = deps.every(() => {
        const raw = current.read();
        const target = raw < METER_FLOOR ? 0 : Math.min(1, raw * METER_GAIN);
        const next = smooth(level, target, ATTACK, RELEASE);
        emitLevel(next < 0.005 ? 0 : next);
      });
    }
    set({ mic: "on" });
  }

  return {
    getState: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    subscribeLevel(fn) {
      levelListeners.add(fn);
      return () => levelListeners.delete(fn);
    },
    async start() {
      await Promise.all([
        state.cameraOn && state.camera === "idle" ? startCamera() : undefined,
        state.micOn && state.mic === "idle" ? startMic() : undefined,
      ]);
    },
    async toggleCamera() {
      if (state.cameraLocked || state.camera === "asking") return;
      if (state.camera === "on") {
        stopCamera();
        set({ camera: "idle", cameraOn: false, videoStream: null });
        return;
      }
      set({ cameraOn: true });
      await startCamera();
    },
    async toggleMic() {
      if (state.micLocked || state.mic === "asking") return;
      if (state.mic === "on") {
        stopMic();
        set({ mic: "idle", micOn: false });
        return;
      }
      set({ micOn: true });
      await startMic();
    },
    choice: () => ({
      camera: state.cameraOn && !state.cameraLocked && state.camera !== "error",
      mic: state.micOn && !state.micLocked,
    }),
    dispose() {
      stopCamera();
      stopMic();
      // Back to idle (choices kept), so a second start() after StrictMode's test unmount works.
      const camera = state.camera === "on" || state.camera === "asking" ? "idle" : state.camera;
      const mic = state.mic === "on" || state.mic === "asking" ? "idle" : state.mic;
      set({ camera, mic, videoStream: null });
    },
  };
}

// ---- Browser wiring ----

function hasMediaDevices(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function";
}

async function openMicForMeter(): Promise<Opened> {
  const secure = typeof window !== "undefined" && window.isSecureContext === true;
  if (!secure || !hasMediaDevices()) return { error: classifyCameraError(null, false) };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints(), video: false });
    if (stream.getAudioTracks().length === 0) {
      stopStream(stream);
      return { error: { kind: "no_camera", message: "No microphone was found." } };
    }
    return { stream };
  } catch (err) {
    return { error: classifyCameraError(err, true) };
  }
}

function createAnalyserMeter(stream: MediaStream): LobbyMeter | null {
  const Ctx =
    typeof window === "undefined"
      ? undefined
      : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!Ctx) return null;
  const ctx = new Ctx();
  // The page usually has a click behind it (the join form), but a reload of the ready page does
  // not: the context then stays suspended and the bars stay flat until the next tap.
  void ctx.resume().catch(() => {});
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  // Connected to the analyser only, never to the speakers or anything that sends.
  source.connect(analyser);
  const buffer = new Float32Array(analyser.fftSize);
  return {
    read() {
      analyser.getFloatTimeDomainData(buffer);
      return rms(buffer);
    },
    close() {
      source.disconnect();
      void ctx.close().catch(() => {});
    },
  };
}

export const BROWSER_LOBBY_DEPS: LobbyDeps = {
  openCamera: () => openCamera(),
  openMic: openMicForMeter,
  createMeter: createAnalyserMeter,
  every(fn) {
    const id = setInterval(fn, 50);
    return () => clearInterval(id);
  },
};

/** The preview for the ready page: starts on mount, stops every track on unmount. */
export function useLobbyPreview(deps: LobbyDeps = BROWSER_LOBBY_DEPS): { preview: LobbyPreview; state: LobbyState } {
  const [preview] = useState(() => createLobbyPreview(deps));
  const state = useSyncExternalStore(preview.subscribe, preview.getState, preview.getState);
  useEffect(() => {
    void preview.start();
    return () => preview.dispose();
  }, [preview]);
  return { preview, state };
}
