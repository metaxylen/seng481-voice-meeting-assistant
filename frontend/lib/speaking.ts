import type { ParticipantInfo } from "@/lib/protocol";

/**
 * Who is talking right now, for the meeting stage (the glowing tiles).
 *
 * Contract: the stage reads a `ReadonlySet<string>` of participant ids. Until the server sends a
 * real `speaking` message (T-42), this file computes a stand-in from what the browser already
 * knows: your own mic while a segment is being recorded, and everyone else for `windowMs` after
 * their latest caption arrived. When T-42 lands, pass the set built from those events as the
 * `speakingIds` prop of `RoomScreen`; nothing else has to change.
 */
export const SPEAKING_WINDOW_MS = 2000;

export type SpeakingInput = {
  /** The current time in milliseconds (`Date.now()`), passed in so the function stays pure. */
  nowMs: number;
  selfId: string | null | undefined;
  /** True while your mic hears speech (`useHandsFreeMic().speaking`). */
  selfSpeaking: boolean;
  /** Participant id to the browser time (ms) at which their latest caption arrived. */
  lastCaptionAt: ReadonlyMap<string, number>;
  windowMs?: number;
};

/** The ids that count as speaking at `nowMs`. */
export function fallbackSpeakingIds({
  nowMs,
  selfId,
  selfSpeaking,
  lastCaptionAt,
  windowMs = SPEAKING_WINDOW_MS,
}: SpeakingInput): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const [id, at] of lastCaptionAt) {
    if (id !== selfId && nowMs >= at && nowMs - at < windowMs) ids.add(id);
  }
  if (selfId && selfSpeaking) ids.add(selfId);
  return ids;
}

/** Milliseconds until the first still-speaking person stops, or null when nobody is. */
export function nextSpeakingExpiry(
  lastCaptionAt: ReadonlyMap<string, number>,
  nowMs: number,
  windowMs = SPEAKING_WINDOW_MS,
): number | null {
  let soonest: number | null = null;
  for (const at of lastCaptionAt.values()) {
    const left = at + windowMs - nowMs;
    if (left > 0 && (soonest === null || left < soonest)) soonest = left;
  }
  // One extra millisecond, so the timer fires after the window has really closed.
  return soonest === null ? null : soonest + 1;
}

/** The participants who wrote these captions (your own lines are not "heard", so they are skipped). */
export function captionAuthorIds(
  lines: ReadonlyArray<{ speakerName: string; own: boolean }>,
  participants: ReadonlyArray<ParticipantInfo>,
): string[] {
  const ids = new Set<string>();
  for (const line of lines) {
    if (line.own) continue;
    const person = participants.find((p) => p.name === line.speakerName);
    if (person) ids.add(person.participant_id);
  }
  return [...ids];
}
