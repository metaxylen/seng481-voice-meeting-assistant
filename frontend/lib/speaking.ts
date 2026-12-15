import type { ParticipantInfo } from "@/lib/protocol";

/**
 * Who is talking right now, as a set of participant ids.
 *
 * The room does not know yet who holds the floor (a `speaking` WebSocket message is planned in
 * T-42). Until it does, two signals stand in for it:
 *   - you: your own mic segment is active (`useHandsFreeMic().speaking`);
 *   - everyone else: their latest caption reached us less than `SPEAKING_WINDOW_MS` ago.
 *
 * This is the only place that guess lives. When real `speaking` events arrive, build the set
 * from them and pass it to `RoomScreen` as `speakingIds`; nothing else changes.
 */
export const SPEAKING_WINDOW_MS = 2000;

export type SpeakingInput = {
  selfId: string | null | undefined;
  /** True while your mic is recording a sentence. */
  selfSpeaking: boolean;
  participants: readonly ParticipantInfo[];
  /** Speaker name -> epoch milliseconds when their latest caption reached this browser. */
  lastHeardAt: ReadonlyMap<string, number>;
  now: number;
  windowMs?: number;
};

export function deriveSpeakingIds({
  selfId,
  selfSpeaking,
  participants,
  lastHeardAt,
  now,
  windowMs = SPEAKING_WINDOW_MS,
}: SpeakingInput): ReadonlySet<string> {
  const ids = new Set<string>();
  if (selfId && selfSpeaking) ids.add(selfId);
  for (const p of participants) {
    if (p.participant_id === selfId) continue;
    const heard = lastHeardAt.get(p.name);
    if (heard !== undefined && now - heard >= 0 && now - heard < windowMs) ids.add(p.participant_id);
  }
  return ids;
}

/** Records the arrival time of captions from other people; returns the same map when nothing is new. */
export function noteHeard(
  previous: ReadonlyMap<string, number>,
  fresh: ReadonlyArray<{ speakerName: string; own: boolean }>,
  now: number,
): ReadonlyMap<string, number> {
  const others = fresh.filter((l) => !l.own);
  if (others.length === 0) return previous;
  const next = new Map(previous);
  for (const line of others) next.set(line.speakerName, now);
  return next;
}

/** Milliseconds until the first person in `lastHeardAt` stops counting as speaking, or null. */
export function nextExpiryIn(
  lastHeardAt: ReadonlyMap<string, number>,
  now: number,
  windowMs = SPEAKING_WINDOW_MS,
): number | null {
  let soonest: number | null = null;
  for (const heard of lastHeardAt.values()) {
    const left = heard + windowMs - now;
    if (left > 0 && (soonest === null || left < soonest)) soonest = left;
  }
  return soonest;
}
