// Who is "polite" in perfect negotiation (T-49). Ids look like `p_12`: compare the numbers,
// never the strings, because "p_10" < "p_9" as text.

/** The number after `p_`, or null when the id has no such number. */
export function participantNumber(id: string): number | null {
  const match = /^p_(\d+)$/.exec(id);
  return match ? Number(match[1]) : null;
}

/** Numeric order of participant ids; plain string order when either has no number. */
export function compareParticipantIds(a: string, b: string): number {
  const na = participantNumber(a);
  const nb = participantNumber(b);
  if (na !== null && nb !== null && na !== nb) return na - nb;
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** The side with the smaller id is polite: it gives way when two offers collide. */
export function isPolite(selfId: string, remoteId: string): boolean {
  return compareParticipantIds(selfId, remoteId) < 0;
}
