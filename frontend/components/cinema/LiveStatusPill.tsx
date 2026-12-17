"use client";

import { useEffect, useState } from "react";
import { formatElapsed } from "@/lib/meetingTimer";

/** Compact status pill showing elapsed time, active participant count, and live speaking pulse. */
export function LiveStatusPill({
  participantCount,
  isSpeaking,
  active,
}: {
  participantCount: number;
  isSpeaking: boolean;
  active: boolean;
}) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!active) return;
    const started = Date.now();
    const id = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [active]);

  return (
    <div
      role="status"
      aria-live="off"
      className="glass inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium text-soft"
    >
      <span
        aria-hidden="true"
        className={
          "size-2 rounded-full transition-colors " +
          (isSpeaking ? "live-dot bg-amber" : active ? "bg-violet-400" : "bg-muted")
        }
      />
      <span className="tabular-nums text-fg">{formatElapsed(elapsed)}</span>
      <span aria-hidden="true" className="text-muted">·</span>
      <span className="tabular-nums">{participantCount}</span>
    </div>
  );
}
