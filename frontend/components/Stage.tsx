"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { MicOffIcon, PlusIcon, CheckIcon } from "@/components/icons";
import { initials, speakerTint } from "@/components/SpeakerChip";
import { languageLabel } from "@/lib/languages";
import type { ParticipantInfo } from "@/lib/protocol";
import { stageColumns, stageRows } from "@/lib/stageLayout";

/** What your own tile shows about your microphone. */
export type SelfMic = {
  /** The mic is open and listening. */
  on: boolean;
  /** Calls `fn` with the loudness (0 to 1) on every tick; returns the unsubscribe function. */
  subscribeLevel: (fn: (level: number) => void) => () => void;
};

function VoiceBars() {
  return (
    <span aria-hidden="true" className="flex h-4 items-end gap-[3px]">
      <span className="level-bar h-full w-[3px] rounded-full bg-current" />
      <span className="level-bar h-full w-[3px] rounded-full bg-current" />
      <span className="level-bar h-full w-[3px] rounded-full bg-current" />
    </span>
  );
}

function Tile({
  person,
  own,
  speaking,
  mic,
}: {
  person: ParticipantInfo;
  own: boolean;
  speaking: boolean;
  mic?: SelfMic;
}) {
  const tint = speakerTint(person.name, own);
  const tileRef = useRef<HTMLLIElement>(null);
  const subscribeLevel = mic?.subscribeLevel;

  // Your own ring swells with your voice. Straight to the element's style: no re-render per tick.
  useEffect(() => {
    if (!own || !subscribeLevel) return;
    let shown = 0;
    return subscribeLevel((level) => {
      const target = Math.min(1, Math.sqrt(level) * 1.5);
      shown = Math.max(target, shown * 0.82);
      tileRef.current?.style.setProperty("--lvl", shown.toFixed(3));
    });
  }, [own, subscribeLevel]);

  const micOff = own && mic && !mic.on;
  const state = speaking ? "speaking" : micOff ? "microphone off" : "";

  return (
    <li ref={tileRef} className="tile" data-tint={tint} data-speaking={speaking}>
      <div className="avatar-wrap">
        <div className="avatar">
          {own ? <span className="voice-level" /> : null}
          <span className="voice-ring" />
          <span className="voice-ring" />
          <span className="avatar-face">{initials(person.name) || "?"}</span>
        </div>
      </div>

      <div className="absolute right-3 top-3 flex items-center gap-2">
        {speaking ? (
          <span
            className="flex size-9 items-center justify-center rounded-full text-page"
            style={{ background: "var(--tint)" }}
          >
            <VoiceBars />
          </span>
        ) : micOff ? (
          <span className="tile-label flex size-9 items-center justify-center rounded-full text-soft">
            <MicOffIcon className="size-[1.125rem]" />
          </span>
        ) : null}
      </div>

      <div className="tile-foot">
        <p className="tile-label flex min-w-0 items-center gap-2 rounded-full py-1.5 pl-3 pr-3.5 text-base font-bold text-fg">
          <span className="truncate">
            {person.name}
            {own ? <span className="font-normal text-soft"> (you)</span> : null}
          </span>
          {state ? <span className="sr-only">, {state}</span> : null}
        </p>
        <p className="tile-label flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-soft">
          <span className="font-display text-base font-semibold tracking-wide text-fg">
            {person.language.toUpperCase()}
          </span>
          <span className="tile-lang-label">{languageLabel(person.language)}</span>
        </p>
      </div>
    </li>
  );
}

/** The empty chair: shown while you are alone, copies the invite link. */
function InviteTile({ onInvite, copied }: { onInvite: () => void; copied: boolean }) {
  return (
    <li className="contents">
      <button
        type="button"
        onClick={onInvite}
        className="tile-empty flex flex-col items-center justify-center gap-3 px-4 text-center"
      >
        <span
          className={
            "flex size-14 items-center justify-center rounded-full border-2 border-dashed transition-colors " +
            (copied ? "border-amber text-amber" : "border-muted text-soft")
          }
        >
          {copied ? <CheckIcon className="size-6" /> : <PlusIcon className="size-6" />}
        </span>
        <span className="flex flex-col gap-0.5">
          <span className="text-lg font-bold text-fg">{copied ? "Link copied" : "Invite someone"}</span>
          <span className="text-base text-muted">
            {copied ? "Send it to them" : "Copy the link and share it"}
          </span>
        </span>
      </button>
    </li>
  );
}

/**
 * The centre of the room: one tile per person. 1 to 2 people get big tiles, 3 to 6 a grid; on a
 * phone up to three sit in a row. `speakingIds` lights the tiles of whoever is talking.
 */
export function Stage({
  participants,
  selfId,
  speakingIds,
  mic,
  onInvite,
  inviteCopied,
}: {
  participants: ReadonlyArray<ParticipantInfo>;
  selfId?: string | null;
  speakingIds: ReadonlySet<string>;
  mic: SelfMic;
  onInvite: () => void;
  inviteCopied: boolean;
}) {
  const alone = participants.length <= 1;
  const count = participants.length + (alone ? 1 : 0);

  if (participants.length === 0) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-lg text-muted">Joining the room&hellip;</p>
      </div>
    );
  }

  const style = {
    "--cols-wide": stageColumns(count, "wide"),
    "--rows-wide": stageRows(count, "wide"),
    "--cols-narrow": stageColumns(count, "narrow"),
    "--rows-narrow": stageRows(count, "narrow"),
  } as CSSProperties;

  return (
    <ul
      aria-label="Participants"
      className="stage-grid"
      data-count={count}
      data-scroll={count > 6}
      style={style}
    >
      {participants.map((p) => {
        const own = p.participant_id === selfId;
        return (
          <Tile
            key={p.participant_id}
            person={p}
            own={own}
            speaking={speakingIds.has(p.participant_id)}
            mic={own ? mic : undefined}
          />
        );
      })}
      {alone ? <InviteTile onInvite={onInvite} copied={inviteCopied} /> : null}
    </ul>
  );
}
