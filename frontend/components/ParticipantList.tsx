import { SpeakerChip, speakerTint, TINT_BG } from "@/components/SpeakerChip";
import { languageLabel } from "@/lib/languages";
import type { ParticipantInfo } from "@/lib/protocol";

/**
 * Who is in the room. `stack`: overlapping initials and a count, for the compact top bar.
 * `rail`: one row per person with their language, for the side rail on wide screens.
 */
export function ParticipantList({
  participants,
  selfId,
  variant = "rail",
  speakingIds,
}: {
  participants: ParticipantInfo[];
  selfId?: string | null;
  variant?: "stack" | "rail";
  /** People who are talking right now (T-42): their chip gets a live amber ring. */
  speakingIds?: ReadonlySet<string>;
}) {
  if (participants.length === 0) return null;

  if (variant === "stack") {
    const shown = participants.slice(0, 4);
    const more = participants.length - shown.length;
    return (
      <div className="flex items-center gap-2">
        <ul aria-label="Participants" className="flex items-center -space-x-1">
          {shown.map((p) => {
            const self = p.participant_id === selfId;
            const talking = speakingIds?.has(p.participant_id) ?? false;
            return (
              <li
                key={p.participant_id}
                className={
                  "rounded-full ring-2 ring-surface " +
                  // An outline, not a ring: the pulsing talk-live animation owns box-shadow.
                  (talking ? "talk-live outline-2 outline-offset-1 outline-amber" : "")
                }
              >
                <SpeakerChip name={p.name} own={self} />
                <span className="sr-only">
                  {p.name}
                  {self ? " (you)" : ""}, {languageLabel(p.language)}
                  {talking ? ", speaking" : ""}
                </span>
              </li>
            );
          })}
          {more > 0 ? (
            <li className="flex size-8 items-center justify-center rounded-full bg-raised font-display text-sm font-semibold text-soft ring-2 ring-surface">
              +{more}
              <span className="sr-only"> more</span>
            </li>
          ) : null}
        </ul>
        <span aria-hidden="true" className="text-sm font-bold tabular-nums text-muted">
          {participants.length}
        </span>
      </div>
    );
  }

  return (
    <ul aria-label="Participants" className="flex flex-col">
      {participants.map((p) => {
        const self = p.participant_id === selfId;
        const talking = speakingIds?.has(p.participant_id) ?? false;
        return (
          <li
            key={p.participant_id}
            className="flex items-center gap-3 border-b border-line/70 py-3 last:border-b-0"
          >
            <span
              className={
                "inline-flex rounded-full " +
                (talking ? "talk-live outline-2 outline-offset-2 outline-amber" : "")
              }
            >
              <SpeakerChip name={p.name} own={self} size="lg" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="truncate text-base font-bold text-fg">
                {p.name}
                {self ? " (you)" : ""}
                {talking ? <span className="sr-only">, speaking</span> : null}
              </span>
              <span className="text-sm text-muted">{languageLabel(p.language)}</span>
            </span>
            <span className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`h-4 w-[3px] rounded-full ${TINT_BG[speakerTint(p.name, self)]}`}
              />
              <span className="rounded-md border border-line px-1.5 py-0.5 font-display text-sm font-semibold tracking-wide text-soft">
                {p.language.toUpperCase()}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
