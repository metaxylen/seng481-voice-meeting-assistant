import type { ParticipantInfo } from "@/lib/protocol";

export type PresenceToast = { id: number; kind: "joined" | "left"; name: string };

/**
 * Who joined and who left between two participant lists, as toast text. You are never named, and
 * `prev === null` (the first list after connecting) gives nothing, so joining a full room does not
 * flash a toast per person already there.
 */
export function diffParticipants(
  prev: readonly ParticipantInfo[] | null,
  next: readonly ParticipantInfo[],
  selfId: string | null | undefined,
): Omit<PresenceToast, "id">[] {
  if (prev === null) return [];
  const before = new Set(prev.map((p) => p.participant_id));
  const after = new Set(next.map((p) => p.participant_id));
  const out: Omit<PresenceToast, "id">[] = [];
  for (const p of next) {
    if (!before.has(p.participant_id) && p.participant_id !== selfId) out.push({ kind: "joined", name: p.name });
  }
  for (const p of prev) {
    if (!after.has(p.participant_id) && p.participant_id !== selfId) out.push({ kind: "left", name: p.name });
  }
  return out;
}
