import type { SpeakerActivity } from "@/lib/roomState";

/** How long a "finishing" entry waits for its caption before it is dropped (ms). */
export const FINISHING_TIMEOUT_MS = 8_000;
/** A "speaking" entry older than this is stale: the backend cuts a sentence at 30 s anyway. */
export const SPEAKING_TIMEOUT_MS = 35_000;

/**
 * The people to show as talking, oldest first. Yourself never; entries that outlived their
 * timeout are dropped (a lost "stopped" message or a sentence that was too short to send).
 */
export function visibleSpeakers(
  speakers: readonly SpeakerActivity[],
  selfId: string | null,
  now: number,
): SpeakerActivity[] {
  return speakers.filter((s) => {
    if (s.participantId === selfId) return false;
    const limit = s.phase === "speaking" ? SPEAKING_TIMEOUT_MS : FINISHING_TIMEOUT_MS;
    return now - s.since < limit;
  });
}

/** "Serenay is speaking", "Serenay and Doruk are speaking", "Serenay, Doruk and 2 more are speaking". */
export function speakingLabel(names: readonly string[]): string {
  if (names.length === 0) return "";
  if (names.length === 1) return `${names[0]} is speaking`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are speaking`;
  const more = names.length - 2;
  return `${names[0]}, ${names[1]} and ${more} more are speaking`;
}
