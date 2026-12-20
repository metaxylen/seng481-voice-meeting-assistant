// The people panel (T-59) as pure functions of what the room already knows: the participants, who
// talks, whose camera is on and the reported mic states. Nothing here is sent by a new message.
import { micBadgeState, type MicBadgeState } from "@/components/cinema/MicBadge";
import { languageLabel } from "@/lib/languages";
import type { ParticipantInfo } from "@/lib/protocol";

export type PeopleRow = {
  id: string;
  name: string;
  /** The language this person reads and speaks, as a label ("Türkçe"). */
  language: string;
  you: boolean;
  speaking: boolean;
  camera: boolean;
  /** Mic badge state, or null when this person reported no mic state yet. */
  mic: MicBadgeState | null;
  /** When this browser first saw them in the room; null for people already here when you joined. */
  joinedAt: number | null;
};

/** You first, then whoever is talking, then everyone else; ties keep the server's join order. */
export function peopleRows(input: {
  participants: readonly ParticipantInfo[];
  selfId: string | null | undefined;
  speakingIds: ReadonlySet<string>;
  camerasOn: readonly string[];
  mics: Readonly<Record<string, boolean>>;
  joinTimes: ReadonlyMap<string, number | null>;
}): PeopleRow[] {
  const { participants, selfId, speakingIds, camerasOn, mics, joinTimes } = input;
  const rank = (p: ParticipantInfo) => (p.participant_id === selfId ? 0 : speakingIds.has(p.participant_id) ? 1 : 2);
  return participants
    .map((p, order) => ({ p, order }))
    .sort((a, b) => rank(a.p) - rank(b.p) || a.order - b.order)
    .map(({ p }) => {
      const speaking = speakingIds.has(p.participant_id);
      return {
        id: p.participant_id,
        name: p.name,
        language: languageLabel(p.language),
        you: p.participant_id === selfId,
        speaking,
        camera: camerasOn.includes(p.participant_id),
        mic: micBadgeState(mics[p.participant_id] ?? null, speaking),
        joinedAt: joinTimes.get(p.participant_id) ?? null,
      };
    });
}

/**
 * The join times this browser knows. The server sends no join time, so people already in the room
 * when we first see it are `null` ("Here before you"); you and everyone arriving later are stamped
 * with `now`. People who left are dropped. Returns the same map when nothing changed.
 */
export function nextJoinTimes(
  prev: ReadonlyMap<string, number | null>,
  ids: readonly string[],
  selfId: string | null | undefined,
  now: number,
): ReadonlyMap<string, number | null> {
  const first = prev.size === 0;
  const same = ids.length === prev.size && ids.every((id) => prev.has(id));
  if (same) return prev;
  const next = new Map<string, number | null>();
  for (const id of ids) {
    if (prev.has(id)) next.set(id, prev.get(id) ?? null);
    else next.set(id, first && id !== selfId ? null : now);
  }
  return next;
}

/** "Joined just now", "Joined 3 min ago", "Joined 1 h 15 min ago", or "Here before you". */
export function joinedText(joinedAt: number | null, now: number): string {
  if (joinedAt === null) return "Here before you";
  const minutes = Math.floor(Math.max(0, now - joinedAt) / 60_000);
  if (minutes < 1) return "Joined just now";
  if (minutes < 60) return `Joined ${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `Joined ${hours} h ago` : `Joined ${hours} h ${rest} min ago`;
}
