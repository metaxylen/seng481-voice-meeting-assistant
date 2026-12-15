"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ParticipantInfo } from "@/lib/protocol";
import type { SpeakerActivity, SubtitleLine } from "@/lib/roomState";
import { visibleSpeakers } from "@/lib/speaking";
import { deriveSpeakingIds, nextExpiryIn, noteHeard } from "@/lib/speakingFallback";

type Stamp = { heard: ReadonlyMap<string, number>; now: number };

/**
 * Who is talking, by participant id. Others come from the real `speaking` events
 * (`room.speakers`, see `lib/speaking.ts`): lit from the moment their mic hears them until
 * their caption lands. Until the first real event of this room arrives (an older backend), the
 * 2 s after each caption (`lib/speakingFallback.ts`) stands in. You are always your own mic,
 * because the server never sends your own `speaking` event back. Pass `override` to force a set.
 */
export function useSpeakingIds({
  selfId,
  selfSpeaking,
  participants,
  lines,
  speakers,
  override,
}: {
  selfId: string | null | undefined;
  selfSpeaking: boolean;
  participants: readonly ParticipantInfo[];
  lines: readonly SubtitleLine[];
  speakers: readonly SpeakerActivity[];
  override?: ReadonlySet<string>;
}): ReadonlySet<string> {
  const [stamp, setStamp] = useState<Stamp>({ heard: new Map(), now: 0 });
  const [realSeen, setRealSeen] = useState(false);
  const [tick, setTick] = useState(() => Date.now());
  const seen = useRef(0);

  if (speakers.length > 0 && !realSeen) setRealSeen(true);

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

  // Fallback only: render once more when the first person's two seconds are over.
  useEffect(() => {
    if (override || realSeen) return;
    const left = nextExpiryIn(stamp.heard, stamp.now);
    if (left === null) return;
    const id = setTimeout(() => setStamp((prev) => ({ heard: prev.heard, now: Date.now() })), left + 20);
    return () => clearTimeout(id);
  }, [stamp, override, realSeen]);

  // Real events: a lost "stopped" message must not light a ring forever, so re-check each second.
  useEffect(() => {
    if (speakers.length === 0) return;
    const id = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [speakers.length]);

  return useMemo(() => {
    if (override) return override;
    const ids = new Set<string>();
    if (selfId && selfSpeaking) ids.add(selfId);
    if (realSeen) {
      const now = Math.max(tick, ...speakers.map((s) => s.since));
      for (const s of visibleSpeakers(speakers, selfId ?? null, now)) ids.add(s.participantId);
      return ids;
    }
    for (const id of deriveSpeakingIds({
      selfId,
      selfSpeaking,
      participants,
      lastHeardAt: stamp.heard,
      now: stamp.now,
    }))
      ids.add(id);
    return ids;
  }, [override, selfId, selfSpeaking, participants, stamp, realSeen, speakers, tick]);
}
