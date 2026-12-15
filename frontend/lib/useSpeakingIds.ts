"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ParticipantInfo } from "@/lib/protocol";
import type { SubtitleLine } from "@/lib/roomState";
import { deriveSpeakingIds, nextExpiryIn, noteHeard } from "@/lib/speaking";

type Stamp = { heard: ReadonlyMap<string, number>; now: number };

/**
 * The fallback for "who is talking": your mic plus the 2 s after each caption from others
 * (see `lib/speaking.ts`). Pass `override` to use real `speaking` events instead.
 */
export function useSpeakingIds({
  selfId,
  selfSpeaking,
  participants,
  lines,
  override,
}: {
  selfId: string | null | undefined;
  selfSpeaking: boolean;
  participants: readonly ParticipantInfo[];
  lines: readonly SubtitleLine[];
  override?: ReadonlySet<string>;
}): ReadonlySet<string> {
  const [stamp, setStamp] = useState<Stamp>({ heard: new Map(), now: 0 });
  const seen = useRef(0);

  // A new caption from someone else: remember when it arrived and render again.
  useEffect(() => {
    const fresh = lines.slice(seen.current);
    seen.current = lines.length;
    if (fresh.length === 0) return;
    const now = Date.now();
    setStamp((prev) => {
      const heard = noteHeard(prev.heard, fresh, now);
      return heard === prev.heard ? prev : { heard, now };
    });
  }, [lines]);

  // Render once more when the first person's two seconds are over, so the glow switches off.
  useEffect(() => {
    if (override) return;
    const left = nextExpiryIn(stamp.heard, stamp.now);
    if (left === null) return;
    const id = setTimeout(() => setStamp((prev) => ({ heard: prev.heard, now: Date.now() })), left + 20);
    return () => clearTimeout(id);
  }, [stamp, override]);

  return useMemo(
    () =>
      override ??
      deriveSpeakingIds({
        selfId,
        selfSpeaking,
        participants,
        lastHeardAt: stamp.heard,
        now: stamp.now,
      }),
    [override, selfId, selfSpeaking, participants, stamp],
  );
}
