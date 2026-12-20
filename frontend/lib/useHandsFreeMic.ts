"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { pickMimeType } from "@/lib/audio";
import { createSegmenter, rmsOf, type Segmenter } from "@/lib/segmenter";
import { useRecorder, type RecordedAudio } from "@/lib/useRecorder";

/**
 * Hands-free microphone: one tap turns listening on, speech is cut into utterances when the
 * speaker pauses (the pure `segmenter` decides where), the mic stays open between sentences.
 * Each segment is one complete MediaRecorder recording, so the protocol is unchanged.
 * Presentation lives elsewhere (`MicControl`): this hook has no markup.
 */
export type MicPhase = "off" | "starting" | "listening" | "denied" | "unsupported";

/** How often the level is read. The segmenter's timing is in milliseconds, so this is its resolution. */
const TICK_MS = 50;
/**
 * While nobody speaks, a fresh recorder starts this often and only the two newest are kept. When
 * speech starts, the older one is used, so the recording begins 0.5 to 1 s before the first
 * syllable (the detector needs a moment to notice, and a recorder needs a moment to start).
 */
const ROTATE_MS = 500;

type Take = {
  recorder: MediaRecorder;
  chunks: Blob[];
  startedAt: number;
  dropped: boolean;
  /** Set when a partial is wanted: the next `dataavailable` is the audio so far. */
  wantPartial?: boolean;
};

/** A partial is sent about this often while a sentence is spoken (live partial captions). */
export const PARTIAL_EVERY_MS = 1000;
/** No partials past this: the server drops longer audio, and a long clip costs too much CPU. */
export const PARTIAL_UNTIL_MS = 14_000;

const noopSubscribe = () => () => {};
const audioContextClass = (): typeof AudioContext | undefined =>
  typeof window === "undefined"
    ? undefined
    : (window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
const canRecord = () =>
  typeof MediaRecorder !== "undefined" &&
  typeof navigator !== "undefined" &&
  !!navigator.mediaDevices?.getUserMedia &&
  pickMimeType() !== null;
const canAnalyse = () => canRecord() && audioContextClass() !== undefined;

export type HandsFreeMic = {
  phase: MicPhase;
  /** True while the segmenter hears speech (a segment is being recorded). */
  speaking: boolean;
  /** True while at least one finished segment is still being handed over. */
  sending: boolean;
  /** No AudioContext: one tap starts a recording and the next tap sends it. */
  manual: boolean;
  /** Name of the error the browser gave when the microphone could not be opened (phase "denied"). */
  failure: string | null;
  /**
   * True while the browser keeps the audio engine paused because the page has had no tap or key
   * press yet (a reload of the ready screen, which starts listening by itself). The level reads
   * zero until `resume()` runs from a user gesture.
   */
  suspended: boolean;
  /** The open microphone stream while listening (live voice sends its track), else null. */
  stream: MediaStream | null;
  resume(): void;
  toggle(): void;
  /** Calls `fn` with the current level (0 to 1) every tick; returns the unsubscribe function. */
  subscribeLevel(fn: (level: number) => void): () => void;
};

/** Speech-friendly capture: no echo of the other people's voices coming from the speakers. */
export function micConstraints(deviceId?: string): MediaTrackConstraints {
  return {
    ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  };
}

export function useHandsFreeMic(
  onSegment: (audio: RecordedAudio) => Promise<void> | void,
  disabled: boolean,
  /** `deviceId`: a specific microphone (the ready screen's picker); default: the system one. */
  options: {
    deviceId?: string;
    /** Audio so far of the sentence being spoken, about once a second (live partial captions). */
    onPartial?: (audio: RecordedAudio) => Promise<void> | void;
  } = {},
): HandsFreeMic {
  const analysable = useSyncExternalStore(noopSubscribe, canAnalyse, () => true);
  const [phase, setPhase] = useState<MicPhase>("off");
  const [speaking, setSpeaking] = useState(false);
  const [pending, setPending] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const [suspended, setSuspended] = useState(false);
  const [micStream, setMicStream] = useState<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const deviceIdRef = useRef(options.deviceId);
  useEffect(() => {
    deviceIdRef.current = options.deviceId;
  });

  const onSegmentRef = useRef(onSegment);
  const onPartialRef = useRef(options.onPartial);
  useEffect(() => {
    onSegmentRef.current = onSegment;
    onPartialRef.current = options.onPartial;
  });
  const listenersRef = useRef(new Set<(level: number) => void>());
  const stopRef = useRef<(() => void) | null>(null);
  const startingRef = useRef(false);
  const unmountedRef = useRef(false);

  const deliver = useCallback((audio: RecordedAudio) => {
    setPending((n) => n + 1);
    const shown = Date.now();
    void Promise.resolve(onSegmentRef.current(audio)).finally(() => {
      // keep "Sending" on screen long enough to be seen
      setTimeout(() => setPending((n) => Math.max(0, n - 1)), Math.max(0, 600 - (Date.now() - shown)));
    });
  }, []);

  // The fallback for a browser without AudioContext: the old one-recording-per-tap recorder.
  const manualRecorder = useRecorder((audio) => {
    if (audio) deliver(audio);
  });

  const stopListening = useCallback(() => {
    stopRef.current?.();
    stopRef.current = null;
  }, []);

  const startListening = useCallback(async () => {
    const mimeType = pickMimeType();
    const Ctx = audioContextClass();
    if (!mimeType || !Ctx || startingRef.current || stopRef.current) return;
    startingRef.current = true;
    setPhase("starting");
    let stream: MediaStream;
    try {
      const deviceId = deviceIdRef.current;
      stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints(deviceId) });
    } catch (err) {
      startingRef.current = false;
      setFailure(err instanceof DOMException ? err.name : "NotAllowedError");
      setPhase("denied");
      return;
    }
    startingRef.current = false;
    setFailure(null);
    if (unmountedRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    const ctx = new Ctx();
    ctxRef.current = ctx;
    const syncSuspended = () => setSuspended(ctx.state === "suspended");
    ctx.onstatechange = syncSuspended;
    void ctx.resume().then(syncSuspended, syncSuspended);
    syncSuspended(); // resume() stays pending while the page has had no gesture
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser); // not connected to the speakers
    const samples = new Float32Array(analyser.fftSize);
    const segmenter: Segmenter = createSegmenter();

    let takes: Take[] = []; // idle: the newest two; speaking: the one being kept
    let rotatedAt = 0;
    let segmentTake: Take | null = null;
    let utteranceId = ""; // shared by the partials and the final of one sentence
    let lastPartialAt = 0;

    const spawn = (): Take | null => {
      try {
        const recorder = new MediaRecorder(stream, { mimeType });
        const take: Take = { recorder, chunks: [], startedAt: Date.now(), dropped: false };
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) take.chunks.push(e.data);
          if (take.wantPartial) {
            // `requestData()` cuts a chunk without stopping: the chunks so far are the audio so far
            take.wantPartial = false;
            if (take.dropped || take.chunks.length === 0 || segmentTake !== take) return;
            const type = recorder.mimeType || mimeType;
            void onPartialRef.current?.({
              blob: new Blob(take.chunks, { type }),
              mimeType: type,
              durationMs: Date.now() - take.startedAt,
              utteranceId,
            });
          }
        };
        recorder.start(); // no timeslice: one complete blob per segment
        return take;
      } catch {
        return null;
      }
    };
    const drop = (take: Take) => {
      take.dropped = true;
      if (take.recorder.state !== "inactive") take.recorder.stop();
    };
    const finishTake = (take: Take) => {
      const id = utteranceId;
      const durationMs = Date.now() - take.startedAt;
      const send = () => {
        if (take.dropped || take.chunks.length === 0) return;
        const type = take.recorder.mimeType || mimeType;
        deliver({ blob: new Blob(take.chunks, { type }), mimeType: type, durationMs, utteranceId: id });
      };
      if (take.recorder.state === "inactive") send();
      else {
        take.recorder.onstop = send; // chunks are complete only after the stop event
        take.recorder.stop();
      }
    };
    const restartRotation = () => {
      const t = spawn();
      takes = t ? [t] : [];
      rotatedAt = performance.now();
    };

    restartRotation();

    const tick = () => {
      analyser.getFloatTimeDomainData(samples);
      const level = rmsOf(samples);
      const now = performance.now();
      listenersRef.current.forEach((fn) => fn(level));

      const event = segmenter.push(level, now);
      if (event?.type === "start") {
        // keep the oldest recorder (the longest pre-roll), drop the rest
        segmentTake = takes[0] ?? null;
        utteranceId = crypto.randomUUID();
        lastPartialAt = now;
        takes.slice(1).forEach(drop);
        takes = [];
        setSpeaking(true);
      } else if (event?.type === "end" || event?.type === "discard") {
        const take = segmentTake;
        segmentTake = null;
        setSpeaking(false);
        if (take) {
          if (event.type === "end") finishTake(take);
          else drop(take);
        }
        restartRotation();
      } else if (segmenter.state() === "speaking") {
        const take = segmentTake;
        if (
          take &&
          onPartialRef.current &&
          take.recorder.state === "recording" &&
          now - lastPartialAt >= PARTIAL_EVERY_MS &&
          Date.now() - take.startedAt < PARTIAL_UNTIL_MS
        ) {
          lastPartialAt = now;
          take.wantPartial = true;
          take.recorder.requestData();
        }
      } else if (now - rotatedAt >= ROTATE_MS) {
        const t = spawn();
        if (t) takes.push(t);
        while (takes.length > 2) drop(takes.shift()!);
        rotatedAt = now;
      }
    };
    const timer = setInterval(tick, TICK_MS);

    setMicStream(stream);
    setPhase("listening");
    stopRef.current = () => {
      setMicStream(null);
      clearInterval(timer);
      const event = segmenter.flush(performance.now());
      if (segmentTake) {
        if (event?.type === "end") finishTake(segmentTake);
        else drop(segmentTake);
      }
      takes.forEach(drop);
      stream.getTracks().forEach((t) => t.stop());
      ctx.onstatechange = null;
      if (ctxRef.current === ctx) ctxRef.current = null;
      setSuspended(false);
      void ctx.close();
      listenersRef.current.forEach((fn) => fn(0));
      setSpeaking(false);
      setPhase("off");
    };
  }, [deliver]);

  const resume = useCallback(() => {
    void ctxRef.current?.resume();
  }, []);

  const toggle = useCallback(() => {
    if (!analysable) {
      // manual fallback: tap to start one recording, tap again to send it
      if (manualRecorder.state === "recording") {
        void manualRecorder.stop().then((audio) => {
          if (audio) deliver(audio);
        });
      } else if (!disabled) {
        void manualRecorder.start();
      }
      return;
    }
    if (stopRef.current) stopListening();
    else if (!disabled) void startListening();
  }, [analysable, deliver, disabled, manualRecorder, startListening, stopListening]);

  // The connection dropped: stop the mic and throw the unfinished audio away.
  useEffect(() => {
    if (!disabled) return;
    if (stopRef.current) stopListening();
    else if (manualRecorder.state === "recording") void manualRecorder.stop();
  }, [disabled, manualRecorder, stopListening]);

  useEffect(() => {
    unmountedRef.current = false; // StrictMode runs cleanup and setup once in development
    return () => {
      unmountedRef.current = true;
      stopRef.current?.();
      stopRef.current = null;
    };
  }, []);

  const subscribeLevel = useCallback((fn: (level: number) => void) => {
    listenersRef.current.add(fn);
    return () => {
      listenersRef.current.delete(fn);
    };
  }, []);

  const manualPhase: MicPhase =
    manualRecorder.state === "recording"
      ? "listening"
      : manualRecorder.state === "denied"
        ? "denied"
        : manualRecorder.state === "unsupported"
          ? "unsupported"
          : "off";
  const effective: MicPhase = analysable ? phase : manualPhase;

  return {
    phase: effective,
    speaking,
    sending: pending > 0,
    manual: !analysable,
    failure,
    suspended,
    stream: analysable ? micStream : null,
    resume,
    toggle,
    subscribeLevel,
  };
}

