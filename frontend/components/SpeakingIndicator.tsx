"use client";

import { useEffect, useState } from "react";
import { SpeakerChip } from "@/components/SpeakerChip";
import type { SpeakerActivity } from "@/lib/roomState";
import { speakingLabel, visibleSpeakers } from "@/lib/speaking";

/**
 * "Serenay is speaking…" with three moving dots, shown above the controls from the moment
 * someone else starts talking until their caption lands (T-42). The state logic and the
 * wording live in `lib/speaking`; this file is markup only.
 */
export function SpeakingIndicator({
  speakers,
  selfId,
}: {
  speakers: SpeakerActivity[];
  selfId: string | null;
}) {
  // Re-check once a second while someone is listed, so stale entries time out on screen.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (speakers.length === 0) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [speakers.length]);

  // `now` only moves forward while the timer runs; a fresh entry is always newer than it.
  const shown = visibleSpeakers(speakers, selfId, Math.max(now, ...speakers.map((s) => s.since)));
  const label = speakingLabel(shown.map((s) => s.name));

  return (
    <div role="status" aria-live="polite" className="min-h-0">
      {shown.length > 0 ? (
        <p className="mx-auto flex w-full max-w-4xl items-center gap-3 px-4 py-2 text-base text-soft sm:px-10">
          <span aria-hidden="true" className="flex -space-x-1">
            {shown.slice(0, 3).map((s) => (
              <span key={s.participantId} className="rounded-full ring-2 ring-amber/70">
                <SpeakerChip name={s.name} />
              </span>
            ))}
          </span>
          <span className="font-bold text-fg">{label}</span>
          <span aria-hidden="true" className="flex items-center gap-1">
            <span className="dot-blink size-1.5 rounded-full bg-amber" />
            <span className="dot-blink size-1.5 rounded-full bg-amber" />
            <span className="dot-blink size-1.5 rounded-full bg-amber" />
          </span>
        </p>
      ) : null}
    </div>
  );
}
