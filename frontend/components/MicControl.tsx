"use client";

import { useEffect, useRef } from "react";
import { MicIcon, MicOffIcon } from "@/components/icons";
import { recorderMessage } from "@/lib/errorMessages";
import type { HandsFreeMic } from "@/lib/useHandsFreeMic";

type Props = {
  /** The hands-free mic from `useHandsFreeMic`, called by the room so the stage can read it too. */
  mic: HandsFreeMic;
  disabled?: boolean;
};

/** Typing in a field or pressing a real button must keep their own Space. */
function spaceIsFree(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return true;
  return !target.closest("input, textarea, select, button, a, summary, [contenteditable='true']");
}

/**
 * The mic button of the control pill. All the logic is in `useHandsFreeMic` and `lib/segmenter`;
 * this file is markup only. Keep: a real button with `aria-pressed`, the live status text
 * (`aria-live`), the level ring reading from `subscribeLevel`, and Space as the shortcut.
 */
export function MicControl({ mic, disabled = false }: Props) {
  const { phase, speaking, sending, manual, toggle, subscribeLevel } = mic;
  const on = phase === "listening";
  const unavailable = phase === "unsupported";
  const off = (disabled && !on) || unavailable;
  const ringRef = useRef<HTMLSpanElement>(null);

  // The level goes straight to the ring's style: a re-render every 50 ms would be wasteful.
  useEffect(() => {
    let shown = 0;
    return subscribeLevel((level) => {
      const target = Math.min(1, Math.sqrt(level) * 1.6);
      shown = Math.max(target, shown * 0.8);
      ringRef.current?.style.setProperty("transform", `scale(${(1 + shown * 0.24).toFixed(3)})`);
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
  // The long version is for screen readers; the pill shows the short one next to the button.
  let status: string;
  let title: string;
  let hint: string;
  if (off && !unavailable) {
    status = "Waiting for the connection";
    title = "Connecting";
    hint = "Mic is not ready yet";
  } else if (phase === "starting") {
    status = "Waiting for the microphone";
    title = "Starting";
    hint = "Allow the microphone";
  } else if (on && manual) {
    status = "Recording. Tap to send";
    title = "Recording";
    hint = "Tap to send";
  } else if (on) {
    status = sending ? "Listening. Sending" : "Listening";
    title = sending ? "Sending" : "Listening";
    hint = speaking ? "Hearing you" : "Tap or Space to mute";
  } else if (sending) {
    status = "Sending";
    title = "Sending";
    hint = "Almost there";
  } else {
    status = manual ? "Tap to record a sentence" : "Tap to start listening";
    title = "Mic off";
    hint = "Tap or Space to talk";
  }

  return (
    <div className="relative flex items-center gap-3">
      <span className="relative flex size-14 shrink-0 items-center justify-center sm:size-16">
        <span
          ref={ringRef}
          aria-hidden="true"
          data-testid="mic-meter"
          data-on={on && !manual}
          className="mic-ring"
        />
        <button
          type="button"
          disabled={off}
          aria-pressed={on}
          aria-label="Microphone"
          aria-describedby="mic-status"
          aria-keyshortcuts="Space"
          onClick={toggle}
          className={
            "relative flex size-full select-none items-center justify-center rounded-full " +
            "transition-[background-color,color,transform] duration-200 active:scale-[0.94] " +
            "disabled:cursor-not-allowed disabled:opacity-45 " +
            (on
              ? "bg-amber text-page hover:bg-[#f5b752] " + (speaking ? "talk-live" : "")
              : "bg-raised text-fg ring-1 ring-inset ring-line hover:bg-[#33363a]")
          }
        >
          {on ? <MicIcon className="size-7" /> : <MicOffIcon className="size-7" />}
        </button>
      </span>
      {/* The state in words too, so it never depends on colour alone; screen readers hear changes. */}
      <p id="mic-status" role="status" aria-live="polite" className="sr-only">
        {status}
      </p>
      <p aria-hidden="true" className="hidden min-w-[8.25rem] flex-col leading-tight xl:flex">
        <span className={"flex items-center gap-2 text-base font-bold " + (on ? "text-amber" : "text-fg")}>
          {on ? <span className="live-dot size-2 rounded-full bg-amber" /> : null}
          {title}
        </span>
        <span className="text-sm text-muted">{hint}</span>
      </p>
      {problem ? (
        <p
          role="alert"
          className="pop-in absolute bottom-full left-0 mb-4 w-max max-w-[min(20rem,80vw)] rounded-xl border border-line border-l-4 border-l-danger bg-raised px-4 py-2.5 text-base text-fg shadow-xl"
        >
          {problem}
        </p>
      ) : null}
    </div>
  );
}
