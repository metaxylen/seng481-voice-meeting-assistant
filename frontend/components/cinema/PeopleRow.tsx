"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { initials, speakerTint } from "@/components/SpeakerChip";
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
}: {
  participants: ParticipantInfo[];
  selfId?: string | null;
  speakingIds: ReadonlySet<string>;
  subscribeLevel?: (fn: (level: number) => void) => () => void;
}) {
  const { shown, hidden } = pickVisiblePeople(participants, speakingIds, selfId, MAX_SHOWN);
  const talking = participants.filter((p) => speakingIds.has(p.participant_id));
  const strip = useRef<HTMLUListElement>(null);
  const talkingKey = talking.map((p) => p.participant_id).join(",");

  // The strip scrolls sideways when the room has more people than fit; bring a talking card
  // into view so the speaker highlight is never off screen.
  useEffect(() => {
    const list = strip.current;
    const card = list?.querySelector<HTMLElement>('[data-speaking="true"]');
    if (!list || !card) return;
    const left = card.offsetLeft - list.offsetLeft;
    const right = left + card.offsetWidth;
    const pad = 16;
    if (left - pad < list.scrollLeft) list.scrollTo({ left: left - pad, behavior: "smooth" });
    else if (right + pad > list.scrollLeft + list.clientWidth)
      list.scrollTo({ left: right + pad - list.clientWidth, behavior: "smooth" });
  }, [talkingKey]);

  return (
    <div>
      <p className="cast-title" aria-hidden="true">
        In the room · {participants.length}
      </p>
      <ul ref={strip} aria-label="People in the room" className="people-strip">
        {shown.map((p, i) => (
          <Person
            key={p.participant_id}
            person={p}
            index={i}
            self={p.participant_id === selfId}
            speaking={speakingIds.has(p.participant_id)}
            subscribeLevel={p.participant_id === selfId ? subscribeLevel : undefined}
          />
        ))}
        {hidden > 0 ? (
          <li className="people-more">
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
  subscribeLevel,
}: {
  person: ParticipantInfo;
  index: number;
  self: boolean;
  speaking: boolean;
  subscribeLevel?: (fn: (level: number) => void) => () => void;
}) {
  const glow = useRef<HTMLSpanElement>(null);
  const tint = speakerTint(person.name, self);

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
      <span className="p-avatar" aria-hidden="true">
        <span ref={glow} className="p-glow" />
        <span className="relative">{initials(person.name) || "?"}</span>
      </span>
      <span className="p-text">
        <span className="person-name">
          {self ? "You" : person.name}
          <span className="sr-only">
            {self ? ` (${person.name})` : ""}, reads {languageLabel(person.language)}
            {speaking ? ", speaking" : ""}
          </span>
        </span>
        <span aria-hidden="true" className="person-lang">
          <span className="person-lang-code">{person.language.toUpperCase()}</span>
          <span className="person-lang-full">{languageLabel(person.language)}</span>
        </span>
      </span>
      <span className="p-eq" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </li>
  );
}
