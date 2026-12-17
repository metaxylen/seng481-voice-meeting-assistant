"use client";

import { useEffect, useRef } from "react";

/**
 * Leave vs end for everyone, like Google Meet: leaving keeps the meeting going for the others,
 * ending it shows everyone the recap. Plain modal: first button focused, Escape or a click on
 * the backdrop cancels, Tab stays inside.
 */
export function EndDialog({
  onLeave,
  onEndAll,
  onCancel,
}: {
  onLeave: () => void;
  onEndAll: () => void;
  onCancel: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    first.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      } else if (e.key === "Tab" && box.current) {
        const items = [...box.current.querySelectorAll<HTMLElement>("button")];
        const head = items[0];
        const tail = items[items.length - 1];
        if (e.shiftKey && document.activeElement === head) {
          e.preventDefault();
          tail.focus();
        } else if (!e.shiftKey && document.activeElement === tail) {
          e.preventDefault();
          head.focus();
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
      <div
        aria-hidden="true"
        onClick={onCancel}
        className="backdrop-in absolute inset-0 bg-black/65 backdrop-blur-sm"
      />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="end-title"
        className="panel-up glass relative flex w-full max-w-md flex-col gap-5 rounded-3xl bg-[#151622]/90 p-6 shadow-[0_30px_90px_rgb(0_0_0/0.65)] sm:p-7"
      >
        <div className="flex flex-col gap-1.5">
          <h2 id="end-title" className="text-2xl font-bold tracking-tight text-fg">
            Leave the meeting?
          </h2>
          <p className="text-base leading-snug text-soft">
            Leaving keeps it going for everyone else. Ending it closes the room for all and shows
            everyone the recap.
          </p>
        </div>
        <div className="flex flex-col gap-2.5">
          <button
            ref={first}
            type="button"
            onClick={onLeave}
            className="min-h-12 rounded-full bg-fg px-5 text-base font-bold text-page transition-colors hover:bg-white"
          >
            Leave meeting
          </button>
          <button
            type="button"
            onClick={onEndAll}
            className="min-h-12 rounded-full bg-danger/15 px-5 text-base font-bold text-danger ring-1 ring-danger/40 transition-colors hover:bg-danger/25"
          >
            End for everyone
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-12 rounded-full px-5 text-base font-bold text-soft transition-colors hover:bg-white/8 hover:text-fg"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
