"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { MAX_RECORD_SECONDS, pickMimeType } from "@/lib/audio";

export type RecordedAudio = {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  /** Set by the hands-free mic: the id the partials of this sentence used. */
  utteranceId?: string;
};
export type RecorderState = "idle" | "recording" | "unsupported" | "denied";

const MIN_PRESS_MS = 300;

const noopSubscribe = () => () => {};
const canRecord = () =>
  typeof MediaRecorder !== "undefined" &&
  typeof navigator !== "undefined" &&
  !!navigator.mediaDevices?.getUserMedia &&
  pickMimeType() !== null;

/**
 * One start/stop pair = one recording. Used by `useHandsFreeMic` only as the fallback for
 * browsers without `AudioContext` (tap to start, tap to send). `onAutoStop` receives the audio
 * when the 30 second limit ends the recording (the caller never called stop()).
 */
export function useRecorder(onAutoStop?: (audio: RecordedAudio | null) => void): {
  state: RecorderState;
  start(): Promise<void>;
  stop(): Promise<RecordedAudio | null>;
} {
  const supported = useSyncExternalStore(noopSubscribe, canRecord, () => true);
  const [inner, setInner] = useState<"idle" | "recording" | "denied">("idle");

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startingRef = useRef<Promise<void> | null>(null);
  const unmountedRef = useRef(false);
  const autoStopRef = useRef(onAutoStop);
  useEffect(() => {
    autoStopRef.current = onAutoStop;
  });

  const releaseMic = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const stop = useCallback(async (): Promise<RecordedAudio | null> => {
    // stop() can arrive while the permission prompt is still open.
    await startingRef.current;
    const recorder = recorderRef.current;
    if (!recorder) return null;
    recorderRef.current = null;
    if (timerRef.current) clearTimeout(timerRef.current);

    return new Promise((resolve) => {
      const finish = () => {
        releaseMic();
        setInner("idle");
        const durationMs = Date.now() - startedAtRef.current;
        const mimeType = recorder.mimeType || "audio/webm";
        if (durationMs < MIN_PRESS_MS || chunksRef.current.length === 0) {
          resolve(null);
          return;
        }
        resolve({ blob: new Blob(chunksRef.current, { type: mimeType }), mimeType, durationMs });
      };
      if (recorder.state === "inactive") {
        finish();
      } else {
        recorder.onstop = finish; // chunks are complete only after the stop event
        recorder.stop();
      }
    });
  }, [releaseMic]);

  const start = useCallback(async (): Promise<void> => {
    if (recorderRef.current || startingRef.current) return;
    const mimeType = pickMimeType();
    if (!mimeType || !navigator.mediaDevices?.getUserMedia) return;

    const begin = (async () => {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        setInner("denied");
        return;
      }
      // The component can unmount while the permission prompt is open.
      if (unmountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, { mimeType });
      } catch {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      streamRef.current = stream;
      recorderRef.current = recorder;
      startedAtRef.current = Date.now();
      recorder.start(); // no timeslice: one complete blob per recording
      setInner("recording");
      timerRef.current = setTimeout(() => {
        void stop().then((audio) => autoStopRef.current?.(audio));
      }, MAX_RECORD_SECONDS * 1000);
    })();
    startingRef.current = begin;
    try {
      await begin;
    } finally {
      startingRef.current = null;
    }
  }, [stop]);

  // Release the microphone if the component unmounts mid-recording.
  useEffect(() => {
    unmountedRef.current = false; // StrictMode runs cleanup and setup once in development
    return () => {
      unmountedRef.current = true;
      if (timerRef.current) clearTimeout(timerRef.current);
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") recorder.stop();
      releaseMic();
    };
  }, [releaseMic]);

  return { state: supported ? inner : "unsupported", start, stop };
}
