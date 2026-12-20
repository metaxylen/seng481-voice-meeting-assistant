"use client";

import { useEffect, useState } from "react";
import { describeElapsed } from "@/lib/meetingClock";
import { formatElapsed } from "@/lib/meetingTimer";

/** Compact status pill showing elapsed time, active participant count, and live speaking pulse. */
export function LiveStatusPill({
  participantCount,
  isSpeaking,
  active,
  startedAt,
}: {
  participantCount: number;
  isSpeaking: boolean;
  active: boolean;
  /**
   * Room start in Unix seconds from the server (T-48): everyone sees the same meeting time and
   * a reconnect does not reset it. Null (older backends): counts from when this pill appeared.
   */
  startedAt: number | null;
}) {
  const [openedAt] = useState(() => Date.now() / 1000);
  const [now, setNow] = useState(openedAt);

  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => window.clearInterval(id);
  }, [active]);

  const elapsed = now - (startedAt ?? openedAt);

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
      <span className="tabular-nums text-fg" aria-label={describeElapsed(elapsed)} title="Meeting time">
        <span aria-hidden="true">{formatElapsed(elapsed)}</span>
      </span>
      <span aria-hidden="true" className="text-muted">·</span>
      <span className="tabular-nums">{participantCount}</span>
    </div>
  );
}
