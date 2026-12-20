"use client";
// DEV-ONLY fake camera mesh (T-50): canvas-drawn video, no network, no backend. It lets the room's
// tiles be built and checked without a second device. It is active only in demo mode builds
// (`DEMO_ENABLED`) and only with `?fakecam=N`, NEXT_PUBLIC_FAKE_CAMERAS=1 or the demo room.
// The room never imports this file: `cameraProvider.ts` decides between it and the real engine.

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { DEMO_ENABLED } from "@/lib/config";
import { classifyCameraError, statusForError, stopStream } from "@/lib/rtc/camera";
import type {
  CameraError,
  CameraMesh,
  CameraStatus,
  PeerDebug,
  PeerState,
  UseCameraMesh,
} from "@/lib/rtc/contract";

export type ForcedCameraState = "denied" | "unavailable" | "insecure" | "busy" | "limit" | "starting";
type ForcedPeerState = "failed" | "connecting" | "reconnecting";

export type FakeCameraConfig = {
  /** How many other people have a fake camera on (0 to 4). */
  remotes: number;
  /** Extra fake people without a camera, for avatar tiles (0 to 2). */
  extras: number;
  /** `start()` ends in this state instead of "on" (`starting` never ends). */
  forcedState: ForcedCameraState | null;
  /** The state of the first fake remote connection. */
  peerState: ForcedPeerState | null;
  /** Your own camera is the real getUserMedia, to check the mirror with a real face. */
  localReal: boolean;
};

type Person = { participant_id: string; name: string; language: string };

const FORCED_STATES: readonly ForcedCameraState[] = ["denied", "unavailable", "insecure", "busy", "limit", "starting"];
const FORCED_PEERS: readonly ForcedPeerState[] = ["failed", "connecting", "reconnecting"];
const FAKE_PEOPLE: readonly Person[] = [
  { participant_id: "fake_1", name: "Ayşe", language: "tr" },
  { participant_id: "fake_2", name: "Bob", language: "en" },
  { participant_id: "fake_3", name: "Chen", language: "en" },
  { participant_id: "fake_4", name: "Dana", language: "de" },
  { participant_id: "fake_5", name: "Emre", language: "tr" },
  { participant_id: "fake_6", name: "Fatma", language: "de" },
];
const DEFAULT_REMOTES = 2;
const START_DELAY_MS = 450;
const RECONNECT_DELAY_MS = 900;
const FPS = 15;

function wholeNumber(value: string | null, max: number): number | null {
  if (value === null || !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return n <= max ? n : null;
}

/** Reads the fake's switches from the page URL; null means the fake stays off. */
export function parseFakeCameraQuery(
  search: string,
  env: { demoEnabled: boolean; envFlag: boolean },
): FakeCameraConfig | null {
  if (!env.demoEnabled) return null;
  const q = new URLSearchParams(search);
  const asked = q.get("fakecam");
  const remotes = wholeNumber(asked, 4);
  const demoRoom = q.get("demo") === "1";
  if (remotes === null && (asked !== null || (!demoRoom && !env.envFlag))) return null;
  const state = q.get("fakecam_state");
  const peer = q.get("fakecam_peer");
  return {
    remotes: remotes ?? DEFAULT_REMOTES,
    extras: wholeNumber(q.get("fakecam_extra"), 2) ?? 0,
    forcedState: FORCED_STATES.find((s) => s === state) ?? null,
    peerState: FORCED_PEERS.find((s) => s === peer) ?? null,
    localReal: q.get("fakecam_local") === "real",
  };
}

type Local = { status: CameraStatus; error: CameraError | null };

/** What start() does from a status: null means nothing (already starting or on). */
export function fakeStart(status: CameraStatus): Local | null {
  if (status === "starting" || status === "on") return null;
  return { status: "starting", error: null };
}

const fakeError = (kind: CameraError["kind"]): CameraError => ({ kind, message: `fake camera: ${kind}` });

/** How a start ends: "on", the forced state, or null for a start that never ends. */
export function fakeFinish(forced: ForcedCameraState | null): Local | null {
  switch (forced) {
    case null:
      return { status: "on", error: null };
    case "starting":
      return null;
    case "denied":
      return { status: "denied", error: fakeError("denied") };
    case "unavailable":
      return { status: "unavailable", error: fakeError("no_camera") };
    case "insecure":
      return { status: "unavailable", error: fakeError("insecure_context") };
    case "busy":
      return { status: "busy", error: fakeError("busy") };
    case "limit":
      return { status: "limit", error: fakeError("limit") };
  }
}

export function fakeToggle(status: CameraStatus): "start" | "stop" | "none" {
  if (status === "starting") return "none";
  return status === "on" ? "stop" : "start";
}

/**
 * Who the fake puts in the room: the real other people first (in join order), then fake people
 * until there are `remotes` cameras, then `extras` fake people without a camera. `people` are
 * only the added fake ones; the room adds them to its participants for the tiles.
 */
export function fakeRoster(
  config: FakeCameraConfig,
  participants: readonly Person[],
  selfId: string | null,
): { people: Person[]; cameraIds: string[] } {
  const others = participants.filter((p) => p.participant_id !== selfId).slice(0, config.remotes);
  const taken = new Set(participants.map((p) => p.participant_id));
  const spare = FAKE_PEOPLE.filter((p) => !taken.has(p.participant_id));
  const added = spare.slice(0, config.remotes - others.length);
  const extras = spare.slice(added.length, added.length + config.extras);
  return {
    people: [...added, ...extras],
    cameraIds: [...others, ...added].map((p) => p.participant_id),
  };
}

const PALETTE = ["#f2aa3c", "#88c4e6", "#efa3b7", "#d6c18e"];

function tintFor(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

/** A 640x360 canvas stream with a moving gradient, the initials, the name and a frame counter. */
function canvasCamera(name: string): { stream: MediaStream; stop: () => void } {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");
  const tint = tintFor(name);
  const letters = name.slice(0, 2).toUpperCase();
  let frame = 0;
  const draw = () => {
    if (!ctx) return;
    frame += 1;
    const x = 320 + Math.sin(frame / 20) * 220;
    const g = ctx.createRadialGradient(x, 150, 20, x, 180, 420);
    g.addColorStop(0, tint);
    g.addColorStop(1, "#14161b");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 640, 360);
    ctx.fillStyle = "rgb(0 0 0 / 0.35)";
    ctx.beginPath();
    ctx.arc(320, 165, 78, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f1eee7";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "600 64px system-ui, sans-serif";
    ctx.fillText(letters, 320, 168);
    ctx.font = "600 22px system-ui, sans-serif";
    ctx.fillText(`${name} · fake camera`, 320, 290);
    ctx.font = "16px ui-monospace, monospace";
    ctx.textAlign = "right";
    ctx.fillText(`frame ${frame}`, 620, 340);
  };
  draw();
  // setInterval, not requestAnimationFrame: rAF stops in background tabs.
  const timer = window.setInterval(draw, 1000 / FPS);
  const stream = canvas.captureStream(FPS);
  return {
    stream,
    stop: () => {
      window.clearInterval(timer);
      stopStream(stream);
    },
  };
}

type Snapshot = {
  status: CameraStatus;
  error: CameraError | null;
  localStream: MediaStream | null;
  remoteStreams: ReadonlyMap<string, MediaStream>;
  peerStates: ReadonlyMap<string, PeerState>;
  remoteIds: readonly string[];
};

const INERT: Snapshot = {
  status: "off",
  error: null,
  localStream: null,
  remoteStreams: new Map(),
  peerStates: new Map(),
  remoteIds: [],
};

/** All the fake's timers and canvases for one mounted room; `dispose()` ends every one. */
class FakeEngine {
  private snapshot: Snapshot = INERT;
  private readonly listeners = new Set<() => void>();
  private readonly cams = new Map<string, { stream: MediaStream; stop: () => void }>();
  private local: { stream: MediaStream; stop: () => void } | null = null;
  private readonly timers = new Set<number>();
  private token = 0;
  private disposed = false;

  constructor(private readonly config: FakeCameraConfig) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.snapshot;

  private set(patch: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of [...this.listeners]) listener();
  }

  private later(fn: () => void, ms: number) {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      if (!this.disposed) fn();
    }, ms);
    this.timers.add(id);
  }

  /** The fake people with a camera on, by id, with the names to draw. */
  setRemotes(people: readonly { id: string; name: string }[]) {
    const ids = people.map((p) => p.id);
    for (const [id, cam] of this.cams) {
      if (!ids.includes(id)) {
        cam.stop();
        this.cams.delete(id);
      }
    }
    for (const p of people) if (!this.cams.has(p.id)) this.cams.set(p.id, canvasCamera(p.name));
    this.publishRemotes(ids);
  }

  private publishRemotes(ids: readonly string[], override?: { id: string; state: PeerState }) {
    const forced = this.config.peerState;
    const remoteStreams = new Map<string, MediaStream>();
    const peerStates = new Map<string, PeerState>();
    ids.forEach((id, i) => {
      const state: PeerState =
        override?.id === id ? override.state : i === 0 && forced ? forced : "connected";
      peerStates.set(id, state);
      // A peer that is still connecting or failed has no video yet; reconnecting keeps the old one.
      const cam = this.cams.get(id);
      if (cam && (state === "connected" || state === "reconnecting")) remoteStreams.set(id, cam.stream);
    });
    this.set({ remoteIds: ids, remoteStreams, peerStates });
  }

  async start() {
    const next = fakeStart(this.snapshot.status);
    if (!next || this.disposed) return;
    const token = ++this.token;
    this.set({ ...next, localStream: null });
    if (this.config.localReal && !this.config.forcedState) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        if (token !== this.token || this.disposed) return stopStream(stream);
        this.local = { stream, stop: () => stopStream(stream) };
        this.set({ status: "on", error: null, localStream: stream });
      } catch (err) {
        if (token !== this.token || this.disposed) return;
        const error = classifyCameraError(err, window.isSecureContext);
        this.set({ status: statusForError(error), error });
      }
      return;
    }
    await new Promise<void>((resolve) => this.later(resolve, START_DELAY_MS));
    if (token !== this.token) return;
    const done = fakeFinish(this.config.forcedState);
    if (!done) return; // forced "starting": never resolves
    if (done.status === "on") {
      this.local = canvasCamera("You");
      this.set({ ...done, localStream: this.local.stream });
    } else {
      this.set({ ...done, localStream: null });
    }
  }

  stop() {
    this.token += 1;
    this.local?.stop();
    this.local = null;
    this.set({ status: "off", error: null, localStream: null });
  }

  reconnectPeer(id: string) {
    console.info("[fakecam] reconnectPeer", id);
    const ids = this.snapshot.remoteIds;
    if (!ids.includes(id)) return;
    this.publishRemotes(ids, { id, state: "connecting" });
    this.later(() => this.publishRemotes(ids, { id, state: "connected" }), RECONNECT_DELAY_MS);
  }

  debug(): PeerDebug[] {
    return [...this.snapshot.peerStates].map(([peerId, state]) => {
      const live = this.snapshot.remoteStreams.has(peerId) && state === "connected";
      return {
        peerId,
        state,
        iceConnectionState: live ? "connected" : "checking",
        candidateType: live ? "host" : null,
        rttMs: live ? 1 : null,
        frameWidth: live ? 640 : null,
        frameHeight: live ? 360 : null,
        framesPerSecond: live ? FPS : null,
        packetsLost: live ? 0 : null,
        bitrateKbps: live ? 480 : null,
      };
    });
  }

  dispose() {
    this.disposed = true;
    this.token += 1;
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
    for (const cam of this.cams.values()) cam.stop();
    this.cams.clear();
    this.local?.stop();
    this.local = null;
    this.snapshot = INERT;
    for (const listener of [...this.listeners]) listener();
  }
}

/** Holds the engine of the current mount so React can subscribe before it exists. */
function createFakeStore() {
  let engine: FakeEngine | null = null;
  let unsubscribe = () => {};
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of [...listeners]) listener();
  };
  return {
    engine: () => engine,
    set(next: FakeEngine | null) {
      unsubscribe();
      engine = next;
      unsubscribe = next ? next.subscribe(notify) : () => {};
      notify();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: (): Snapshot => (engine ? engine.getSnapshot() : INERT),
  };
}

const noSubscribe = () => () => {};
const readSearch = () => window.location.search;
const serverSearch = () => "";
const ENV_FLAG = process.env.NEXT_PUBLIC_FAKE_CAMERAS === "1";

/** The fake's switches for this page, or null when the fake is off. */
export function useFakeCameraConfig(): FakeCameraConfig | null {
  const search = useSyncExternalStore(noSubscribe, readSearch, serverSearch);
  return useMemo(() => parseFakeCameraQuery(search, { demoEnabled: DEMO_ENABLED, envFlag: ENV_FLAG }), [search]);
}

export const useFakeCameraMesh: UseCameraMesh = (room, options = {}) => {
  const config = useFakeCameraConfig();
  const enabled = (options.enabled ?? true) && config !== null;
  const [store] = useState(createFakeStore);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const configKey = config ? JSON.stringify(config) : "";

  useEffect(() => {
    if (!enabled || !configKey || room.ended) return;
    const engine = new FakeEngine(JSON.parse(configKey) as FakeCameraConfig);
    store.set(engine);
    return () => {
      engine.dispose();
      if (store.engine() === engine) store.set(null);
    };
  }, [enabled, configKey, room.ended, store]);

  // Which fake cameras exist follows the room's people (ids and names only).
  const { participants, selfId } = room;
  const remoteKey = useMemo(() => {
    if (!config) return "";
    const { cameraIds, people } = fakeRoster(config, participants, selfId);
    const everyone = [...participants, ...people];
    return JSON.stringify(cameraIds.map((id) => ({ id, name: everyone.find((p) => p.participant_id === id)?.name ?? id })));
  }, [config, participants, selfId]);
  // Runs after the engine effect above, and again whenever that effect made a new engine.
  useEffect(() => {
    if (!remoteKey) return;
    store.engine()?.setRemotes(JSON.parse(remoteKey) as { id: string; name: string }[]);
  }, [remoteKey, store, enabled, configKey, room.ended]);

  const start = useCallback(async () => store.engine()?.start(), [store]);
  const stop = useCallback(() => store.engine()?.stop(), [store]);
  const toggle = useCallback(async () => {
    const engine = store.engine();
    if (!engine) return;
    const action = fakeToggle(engine.getSnapshot().status);
    if (action === "start") await engine.start();
    else if (action === "stop") engine.stop();
  }, [store]);
  const reconnectPeer = useCallback((id: string) => store.engine()?.reconnectPeer(id), [store]);
  const debug = useCallback(async () => store.engine()?.debug() ?? [], [store]);

  const forcedLimit = config?.forcedState === "limit";
  const camerasOn = useMemo(
    () => (snapshot.status === "on" && selfId ? [...snapshot.remoteIds, selfId] : snapshot.remoteIds),
    [snapshot.status, snapshot.remoteIds, selfId],
  );

  return useMemo<CameraMesh>(
    () => ({
      status: snapshot.status,
      error: snapshot.error,
      localStream: snapshot.status === "on" ? snapshot.localStream : null,
      remoteStreams: snapshot.remoteStreams,
      peerStates: snapshot.peerStates,
      camerasOn,
      supported: true,
      roomFull: forcedLimit && snapshot.status === "limit",
      start,
      stop,
      toggle,
      retry: start,
      reconnectPeer,
      debug,
    }),
    [snapshot, camerasOn, forcedLimit, start, stop, toggle, reconnectPeer, debug],
  );
};
