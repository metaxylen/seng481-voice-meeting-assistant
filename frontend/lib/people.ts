import type { ParticipantInfo } from "@/lib/protocol";

/**
 * The people shown in the row of avatar rings. When the room is bigger than the row, you and
 * whoever is talking always stay in it; the rest fill up in join order. The row keeps the
 * server's order, so nobody jumps around when someone starts talking.
 */
export function pickVisiblePeople(
  participants: readonly ParticipantInfo[],
  speakingIds: ReadonlySet<string>,
  selfId: string | null | undefined,
  max: number,
): { shown: ParticipantInfo[]; hidden: number } {
  if (participants.length <= max) return { shown: [...participants], hidden: 0 };
  const keep = new Set<string>();
  for (const p of participants) {
    if (keep.size >= max) break;
    if (p.participant_id === selfId || speakingIds.has(p.participant_id)) keep.add(p.participant_id);
  }
  for (const p of participants) {
    if (keep.size >= max) break;
    keep.add(p.participant_id);
  }
  const shown = participants.filter((p) => keep.has(p.participant_id));
  return { shown, hidden: participants.length - shown.length };
}
