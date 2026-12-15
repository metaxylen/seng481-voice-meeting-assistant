"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ParticipantInfo } from "@/lib/protocol";
import type { SubtitleLine } from "@/lib/roomState";
import {
  captionAuthorIds,
  fallbackSpeakingIds,
  nextSpeakingExpiry,
  SPEAKING_WINDOW_MS,
} from "@/lib/speaking";

/**
 * The set of participant ids that are talking now. `override` (the real `speaking` events, T-42)
 * wins when given; otherwise the stand-in from `lib/speaking` is used: your mic, plus the 2 s after
 * each other person's latest caption. The browser's own clock times the arrival, so a server clock
 * that is off does not matter.
 */
export function useSpeakingIds({
  lines,
  participants,
  selfId,
  selfSpeaking,
  override,
}: {
  lines: ReadonlyArray<SubtitleLine>;
  participants: ReadonlyArray<ParticipantInfo>;
  selfId: string | null | undefined;
  selfSpeaking: boolean;
  override?: ReadonlySet<string>;
}): ReadonlySet<string> {
  const [lastCaptionAt, setLastCaptionAt] = useState<ReadonlyMap<string, number>>(() => new Map());
  const [nowMs, setNowMs] = useState(0);
  // Captions that were already there when the screen opened are history, not speech.
  const seen = useRef(lines.length);

  useEffect(() => {
    if (lines.length <= seen.current) return;
    const fresh = lines.slice(seen.current);
    seen.current = lines.length;
    const ids = captionAuthorIds(fresh, participants);
    if (ids.length === 0) return;
    const t = Date.now();
    setLastCaptionAt((prev) => {
      const next = new Map(prev);
      for (const id of ids) next.set(id, t);
      return next;
    });
    setNowMs(t);
  }, [lines, participants]);

  // Wake up when the earliest speaker's window closes, so the glow goes out on time.
  useEffect(() => {
    const wake = nextSpeakingExpiry(lastCaptionAt, nowMs, SPEAKING_WINDOW_MS);
    if (wake === null) return;
    const id = setTimeout(() => setNowMs(Date.now()), wake);
    return () => clearTimeout(id);
  }, [lastCaptionAt, nowMs]);

  return useMemo(
    () => override ?? fallbackSpeakingIds({ nowMs, selfId, selfSpeaking, lastCaptionAt }),
    [override, nowMs, selfId, selfSpeaking, lastCaptionAt],
  );
}
