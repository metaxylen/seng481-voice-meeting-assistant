"use client";

import { useEffect, useRef, useState } from "react";
import { recorderMessage } from "@/lib/errorMessages";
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
  const problem = recorderMessage(state);
  const off = (disabled && !recording) || state === "unsupported";
  const clock = "0:" + String(seconds).padStart(2, "0");

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        // Not set while recording, so the release events still arrive.
        disabled={off}
        aria-pressed={recording}
        aria-describedby="talk-status"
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
          // A large round target (112 px, 128 px from sm up): easy to find and hold.
          "flex size-28 touch-none select-none flex-col items-center justify-center gap-1 rounded-full " +
          "text-base font-bold leading-tight sm:size-32 " +
          "transition-[background-color,transform,box-shadow] active:scale-[0.96] " +
          "disabled:cursor-not-allowed disabled:border-2 disabled:border-dashed disabled:border-line " +
          "disabled:bg-ink-3 disabled:text-fog-dim disabled:shadow-none " +
          (recording
            ? "talk-live bg-amber text-ink"
            : "bg-violet-deep text-white shadow-[0_10px_40px_-8px_rgb(124_58_237/0.7)] hover:bg-violet")
        }
      >
        <MicIcon />
        <span className="max-w-[5.5rem] text-center">{label}</span>
      </button>
      {/* The state in words too, so it never depends on colour alone. */}
      <p id="talk-status" aria-live="polite" className="min-h-6 text-base">
        {recording ? (
          <span className="flex items-center gap-2 font-bold text-amber">
            <span aria-hidden="true" className="size-2.5 rounded-full bg-amber" />
            Recording <span className="tabular-nums">{clock}</span>
          </span>
        ) : off ? (
          <span className="text-fog-dim">Waiting for the connection</span>
        ) : (
          <span className="text-fog-dim">Speak, then let go</span>
        )}
      </p>
      {problem ? (
        <p role="alert" className="max-w-xs text-center text-sm text-rose">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

function MicIcon() {
  return (
    <svg
      aria-hidden="true"
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}
