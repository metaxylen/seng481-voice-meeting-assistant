"use client";

import { useEffect, useRef } from "react";
import { recorderMessage } from "@/lib/errorMessages";
import type { HandsFreeMic } from "@/lib/useHandsFreeMic";

/** Typing in a field or pressing a real button must keep their own Space. */
function spaceIsFree(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return true;
  return !target.closest("input, textarea, select, button, a, summary, [contenteditable='true']");
}

/** The words for what the mic is doing, so the state never depends on colour alone. */
export function micStatusText(mic: HandsFreeMic, disabled: boolean): string {
  const on = mic.phase === "listening";
  const off = (disabled && !on) || mic.phase === "unsupported";
  if (off && mic.phase !== "unsupported") return "Waiting for the connection";
  if (mic.phase === "starting") return "Waiting for the microphone";
  if (on && mic.manual) return "Recording. Tap to send";
  if (on) return mic.sending ? "Listening. Sending" : "Listening";
  if (mic.sending) return "Sending";
  return mic.manual ? "Tap to record a sentence" : "Tap to start listening";
}

/**
 * The microphone toggle, the centrepiece of the control dock. All the logic is in
 * `useHandsFreeMic` and `lib/segmenter`; this file is markup only. Keep: a real button with
 * `aria-pressed`, the live status text (`MicStatus`, `aria-live`), and the level halo reading
 * from `subscribeLevel`. Space toggles the mic from anywhere on the page.
 */
export function MicControl({ mic, disabled = false }: { mic: HandsFreeMic; disabled?: boolean }) {
  const { phase, speaking, toggle, subscribeLevel } = mic;
  const on = phase === "listening";
  const off = (disabled && !on) || phase === "unsupported";
  const haloRef = useRef<HTMLSpanElement>(null);

  // The level goes straight to the halo's style: a re-render every 50 ms would be wasteful.
  useEffect(() => {
    let shown = 0;
    return subscribeLevel((level) => {
      const target = Math.min(1, Math.sqrt(level) * 1.6);
      shown = Math.max(target, shown * 0.8);
      haloRef.current?.style.setProperty("--lvl", shown.toFixed(3));
    });
  }, [subscribeLevel]);

  const toggleRef = useRef(toggle);
  useEffect(() => {
    toggleRef.current = toggle;
  });
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.code !== "Space" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!spaceIsFree(e.target)) return;
      // An open dialog (shortcuts, end meeting) owns the keyboard.
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      toggleRef.current();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <span className="relative flex items-center justify-center" data-mic={on ? "on" : "off"}>
      <span ref={haloRef} aria-hidden="true" className="mic-halo" />
      <span aria-hidden="true" className="mic-ring" />
      <button
        type="button"
        disabled={off}
        aria-pressed={on}
        aria-label="Microphone"
        aria-describedby="mic-status"
        aria-keyshortcuts="Space"
        onClick={toggle}
        className={
          "relative flex size-[4.75rem] select-none items-center justify-center rounded-full max-[481px]:size-[4.5rem] max-[361px]:size-14 sm:size-[5.25rem] " +
          "transition-[background-color,color,transform] duration-200 active:scale-[0.95] " +
          "disabled:cursor-not-allowed disabled:bg-white/5 disabled:text-muted " +
          (on
            ? "bg-amber text-page hover:bg-[#f5b752] " + (speaking ? "scale-[1.05]" : "")
            : "bg-fg text-page hover:bg-white")
        }
      >
        <MicIcon />
      </button>
    </span>
  );
}

/** What the mic is doing, in words, under the dock. Also names the Space shortcut when it is off. */
export function MicStatus({ mic, disabled = false }: { mic: HandsFreeMic; disabled?: boolean }) {
  const on = mic.phase === "listening";
  const problem = recorderMessage(mic.phase);
  const text = micStatusText(mic, disabled);
  return (
    <div className="flex min-h-6 flex-col items-center gap-1">
      <p id="mic-status" role="status" aria-live="polite" className="text-center text-[0.9375rem] leading-snug">
        {on ? (
          <span className="flex items-center justify-center gap-2 font-bold text-amber">
            <span aria-hidden="true" className="live-dot size-2 rounded-full bg-amber" />
            {text}
          </span>
        ) : (
          <span className="text-soft">
            {text}
            {!mic.manual && mic.phase === "off" && !disabled ? (
              <span className="max-sm:hidden">
                {" "}
                <span aria-hidden="true">&middot;</span>{" "}
                <kbd className="rounded border border-white/20 px-1.5 py-px font-sans text-[0.8125rem]">Space</kbd>
              </span>
            ) : null}
          </span>
        )}
      </p>
      {problem ? (
        <p role="alert" className="max-w-xs text-center text-[0.9375rem] text-danger">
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
      width="30"
      height="30"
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
