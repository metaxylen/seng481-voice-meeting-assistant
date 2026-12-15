"use client";

import { useEffect, useRef } from "react";
import { recorderMessage } from "@/lib/errorMessages";
import { useHandsFreeMic } from "@/lib/useHandsFreeMic";
import type { RecordedAudio } from "@/lib/useRecorder";

type Props = {
  /** Called once per finished segment; the returned promise keeps "Sending" on screen. */
  onRecorded: (audio: RecordedAudio) => Promise<void> | void;
  disabled?: boolean;
  /** Told when your speech starts and stops, so others can see you talking (T-42). */
  onSpeakingChange?: (active: boolean) => void;
};

/** Typing in a field or pressing a real button must keep their own Space. */
function spaceIsFree(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return true;
  return !target.closest("input, textarea, select, button, a, summary, [contenteditable='true']");
}

/**
 * The microphone toggle. All the logic is in `useHandsFreeMic` and `lib/segmenter`; this file is
 * markup only, so it can be restyled freely. Keep: a real button with `aria-pressed`, the
 * live status text (`aria-live`), and the level meter reading from `subscribeLevel`.
 */
export function MicControl({ onRecorded, disabled = false, onSpeakingChange }: Props) {
  const mic = useHandsFreeMic(onRecorded, disabled);
  const { phase, speaking, sending, manual, toggle, subscribeLevel } = mic;

  // Only real changes are reported; a new callback identity must not resend the same state.
  const speakingChangeRef = useRef(onSpeakingChange);
  useEffect(() => {
    speakingChangeRef.current = onSpeakingChange;
  });
  const reportedRef = useRef(false);
  useEffect(() => {
    if (speaking === reportedRef.current) return;
    reportedRef.current = speaking;
    speakingChangeRef.current?.(speaking);
  }, [speaking]);
  const on = phase === "listening";
  const unavailable = phase === "unsupported";
  const off = (disabled && !on) || unavailable;
  const meterRef = useRef<HTMLSpanElement>(null);

  // The level goes straight to the bar's style: a re-render every 50 ms would be wasteful.
  useEffect(() => {
    let shown = 0;
    return subscribeLevel((level) => {
      const target = Math.min(1, Math.sqrt(level) * 1.6);
      shown = Math.max(target, shown * 0.8);
      meterRef.current?.style.setProperty("transform", `scaleX(${shown.toFixed(3)})`);
    });
  }, [subscribeLevel]);

  // Space toggles the mic from anywhere on the page (a focused button handles its own Space).
  const toggleRef = useRef(toggle);
  useEffect(() => {
    toggleRef.current = toggle;
  });
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.code !== "Space" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!spaceIsFree(e.target)) return;
      e.preventDefault();
      toggleRef.current();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const problem = recorderMessage(phase);
  let status: string;
  if (off && !unavailable) status = "Waiting for the connection";
  else if (phase === "starting") status = "Waiting for the microphone";
  else if (on && manual) status = "Recording. Tap to send";
  else if (on) status = sending ? "Listening. Sending" : "Listening";
  else if (sending) status = "Sending";
  else status = manual ? "Tap to record a sentence" : "Tap to start listening";

  return (
    <div className="flex w-full max-w-[8.75rem] flex-col items-center gap-2">
      <span
        className={
          "relative flex items-center justify-center rounded-full p-2 transition-colors duration-300 " +
          (on ? "bg-amber/15 ring-2 ring-amber" : off ? "ring-1 ring-line" : "ring-1 ring-amber/35")
        }
      >
        <button
          type="button"
          disabled={off}
          aria-pressed={on}
          aria-describedby="mic-status"
          aria-keyshortcuts="Space"
          onClick={toggle}
          className={
            // 104 px (120 px from sm up): far above the 44 px minimum, easy to hit on a phone.
            "flex size-26 select-none flex-col items-center justify-center gap-1 rounded-full " +
            "bg-amber text-page text-base font-bold leading-tight sm:size-30 " +
            "shadow-[inset_0_-6px_0_rgb(0_0_0/0.14),inset_0_2px_0_rgb(255_255_255/0.25)] " +
            "transition-[background-color,color,transform,box-shadow] duration-200 " +
            "hover:bg-[#f5b752] active:scale-[0.95] " +
            "disabled:cursor-not-allowed disabled:border-2 disabled:border-dashed disabled:border-line " +
            "disabled:bg-surface disabled:text-muted disabled:shadow-none " +
            (on && speaking ? "talk-live scale-[1.04]" : "")
          }
        >
          <MicIcon />
          <span className="max-w-[5.5rem] text-center">Microphone</span>
        </button>
      </span>
      {/* The level, only while the mic is open. It is decoration: the words below carry the state. */}
      <span
        aria-hidden="true"
        data-testid="mic-meter"
        className={
          "h-2 w-28 overflow-hidden rounded-full bg-raised transition-opacity duration-200 " +
          (on && !manual ? "opacity-100" : "opacity-0")
        }
      >
        <span
          ref={meterRef}
          className={
            "block h-full origin-left rounded-full " + (speaking ? "bg-amber" : "bg-muted")
          }
          style={{ transform: "scaleX(0)" }}
        />
      </span>
      {/* The state in words too, so it never depends on colour alone; screen readers hear changes. */}
      <p id="mic-status" role="status" aria-live="polite" className="min-h-6 text-center text-base leading-snug">
        {on ? (
          <span className="flex items-center justify-center gap-2 font-bold text-amber">
            <span aria-hidden="true" className="live-dot size-2.5 rounded-full bg-amber" />
            {status}
          </span>
        ) : (
          <span className="text-muted">{status}</span>
        )}
      </p>
      {problem ? (
        <p role="alert" className="max-w-xs text-center text-base text-danger">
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
