"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { initials, speakerTint } from "@/components/SpeakerChip";
import { MicBadge, micBadgeState } from "@/components/cinema/MicBadge";
import { TINT_VAR } from "@/components/cinema/tint";
import { languageLabel } from "@/lib/languages";
import { pickVisiblePeople } from "@/lib/people";
import type { ParticipantInfo } from "@/lib/protocol";

const MAX_SHOWN = 7;

/**
 * Who is here, who is talking, who is listening: one avatar ring per person. A talking person's
 * ring grows, lights up in their colour and breathes. For you the breathing follows the real mic
 * level (`subscribeLevel`); for everyone else no level reaches this browser, so it is a steady
 * pulse for as long as `speakingIds` says they talk.
 */
export function PeopleRow({
  participants,
  selfId,
  speakingIds,
  subscribeLevel,
  mics = {},
}: {
  participants: ParticipantInfo[];
  selfId?: string | null;
  speakingIds: ReadonlySet<string>;
  subscribeLevel?: (fn: (level: number) => void) => () => void;
  /** Mic state by participant id; a missing id is unknown (no badge). */
  mics?: Readonly<Record<string, boolean>>;
}) {
  const { shown, hidden } = pickVisiblePeople(participants, speakingIds, selfId, MAX_SHOWN);
  const talking = participants.filter((p) => speakingIds.has(p.participant_id));

  return (
    <div>
      <ul aria-label="People in the room" className="flex items-start justify-center gap-0.5 sm:gap-2">
        {shown.map((p, i) => (
          <Person
            key={p.participant_id}
            person={p}
            index={i}
            self={p.participant_id === selfId}
            speaking={speakingIds.has(p.participant_id)}
            mic={mics[p.participant_id] ?? null}
            subscribeLevel={p.participant_id === selfId ? subscribeLevel : undefined}
          />
        ))}
        {hidden > 0 ? (
          <li className="flex h-11 w-11 items-center justify-center self-start rounded-full border border-white/15 font-display text-sm font-semibold text-soft sm:h-[3.75rem] sm:w-[3.75rem]">
            +{hidden}
            <span className="sr-only"> more people</span>
          </li>
        ) : null}
      </ul>
      <p role="status" className="sr-only">
        {talking.length > 0 ? `${talking.map((p) => p.name).join(", ")} speaking` : ""}
      </p>
    </div>
  );
}

function Person({
  person,
  index,
  self,
  speaking,
  mic,
  subscribeLevel,
}: {
  person: ParticipantInfo;
  index: number;
  self: boolean;
  speaking: boolean;
  mic: boolean | null;
  subscribeLevel?: (fn: (level: number) => void) => () => void;
}) {
  const glow = useRef<HTMLSpanElement>(null);
  const tint = speakerTint(person.name, self);
  const micState = micBadgeState(mic, speaking);

  // Your own ring: the level goes straight to the style, no render per tick.
  useEffect(() => {
    if (!subscribeLevel) return;
    let shownLevel = 0;
    return subscribeLevel((level) => {
      const target = Math.min(1, Math.sqrt(level) * 1.7);
      shownLevel = Math.max(target, shownLevel * 0.82);
      glow.current?.style.setProperty("--lvl", shownLevel.toFixed(3));
    });
  }, [subscribeLevel]);

  return (
    <li
      data-speaking={speaking}
      data-breathe={!self}
      className="person"
      style={{ "--tint": TINT_VAR[tint], "--d": `${-(index % 4) * 0.28}s` } as CSSProperties}
    >
      <span className="p-ring" aria-hidden="true">
        <span ref={glow} className="p-glow" />
        <span className="p-line" />
        <span className="avatar">{initials(person.name) || "?"}</span>
        {micState ? (
          <span className="p-mic">
            <MicBadge state={micState} compact />
          </span>
        ) : null}
      </span>
      <span className="person-name">
        {self ? "You" : person.name}
        <span className="sr-only">
          {self ? ` (${person.name})` : ""}, reads {languageLabel(person.language)}
          {speaking ? ", speaking" : ""}
        </span>
      </span>
      <span aria-hidden="true" className="person-lang">
        {person.language.toUpperCase()}
      </span>
    </li>
  );
}
