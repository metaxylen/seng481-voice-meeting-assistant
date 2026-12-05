"use client";

import { useEffect, useRef, useState } from "react";
import { useRecorder, type RecordedAudio } from "@/lib/useRecorder";

type Props = {
  onRecorded: (audio: RecordedAudio) => void;
  disabled?: boolean;
};

export function PushToTalkButton({ onRecorded, disabled }: Props) {
  const holding = useRef(false);
  const { state, start, stop } = useRecorder((audio) => {
    holding.current = false;
    if (audio) onRecorded(audio);
  });
  const [seconds, setSeconds] = useState(0);
  const recording = state === "recording";

  // The connection dropped mid-hold: stop the mic and throw the audio away.
  useEffect(() => {
    if (disabled && holding.current) {
      holding.current = false;
      void stop();
    }
  }, [disabled, stop]);

  useEffect(() => {
    if (!recording) return;
    const startedAt = Date.now();
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 250);
    return () => {
      clearInterval(id);
      setSeconds(0);
    };
  }, [recording]);

  function press() {
    if (disabled || state === "unsupported" || holding.current) return;
    holding.current = true;
    void start();
  }

  async function release() {
    if (!holding.current) return;
    holding.current = false;
    const audio = await stop();
    if (audio) onRecorded(audio);
  }

  const label = recording ? "Release to send" : "Hold to talk";

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        // Not set while recording, so the release events still arrive.
        disabled={(disabled && !recording) || state === "unsupported"}
        aria-pressed={recording}
        onPointerDown={press}
        onPointerUp={release}
        onPointerLeave={release}
        onPointerCancel={release}
        onKeyDown={(e) => {
          if (e.code === "Space" && !e.repeat) {
            e.preventDefault();
            press();
          }
        }}
        onKeyUp={(e) => {
          if (e.code === "Space") {
            e.preventDefault();
            void release();
          }
        }}
        onContextMenu={(e) => e.preventDefault()}
        className={
          "flex h-16 min-w-52 touch-none select-none items-center justify-center gap-3 rounded-full px-8 text-lg font-semibold " +
          "transition-[background-color,transform] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 " +
          (recording
            ? "talk-live bg-amber text-ink"
            : "bg-[#7c3aed] text-white hover:bg-violet")
        }
      >
        <span
          aria-hidden="true"
          className={"size-3 rounded-full " + (recording ? "bg-ink" : "bg-white/80")}
        />
        {label}
        {recording ? (
          <span className="tabular-nums text-base font-medium">
            0:{String(seconds).padStart(2, "0")}
          </span>
        ) : null}
      </button>
      {state === "denied" ? (
        <p role="alert" className="max-w-xs text-center text-sm text-rose">
          Microphone blocked. Allow it in the browser address bar and press the button again.
        </p>
      ) : null}
      {state === "unsupported" ? (
        <p role="alert" className="max-w-xs text-center text-sm text-rose">
          This browser cannot record audio. Use Chrome, Edge, Firefox or Safari.
        </p>
      ) : null}
    </div>
  );
}
