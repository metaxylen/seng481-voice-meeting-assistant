import type { ParticipantInfo } from "@/lib/protocol";

export function ParticipantList({
  participants,
  selfId,
}: {
  participants: ParticipantInfo[];
  selfId?: string | null;
}) {
  if (participants.length === 0) return null;
  return (
    <ul aria-label="Participants" className="flex flex-wrap gap-2">
      {participants.map((p) => (
        <li
          key={p.participant_id}
          className="flex items-center gap-2 rounded-full border border-line bg-ink-2 py-1 pl-3 pr-2 text-sm"
        >
          <span>
            {p.name}
            {p.participant_id === selfId ? " (you)" : ""}
          </span>
          <span className="rounded-full bg-ink-3 px-2 py-0.5 text-xs font-medium text-fog-dim">
            {p.language.toUpperCase()}
          </span>
        </li>
      ))}
    </ul>
  );
}
