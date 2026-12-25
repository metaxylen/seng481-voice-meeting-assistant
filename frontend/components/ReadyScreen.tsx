"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import "@/app/lobby.css";
import { BrandMark } from "@/components/BrandMark";
import { LobbyPreview } from "@/components/LobbyPreview";
import { PipelineCheck } from "@/components/PipelineCheck";
import { SpeakerChip } from "@/components/SpeakerChip";
import { languageLabel } from "@/lib/languages";
import { nameInUse, pickTargetLanguage, roomIsFull, ROOM_CAPACITY } from "@/lib/precheck";
import { saveJoinInfo, type JoinInfo } from "@/lib/session";
import { useLobbyPreview } from "@/lib/useLobbyPreview";
import { usePeek } from "@/lib/usePeek";

export function ReadyScreen({ info, onJoin }: { info: JoinInfo; onJoin(): void }) {
  const peek = usePeek(info.roomId);
  const [passed, setPassed] = useState(false);
  const onPassedChange = useCallback((value: boolean) => setPassed(value), []);
  const lobby = useLobbyPreview();
  // Join: save the camera and mic choice for the room, then stop the preview so the camera light
  // goes out before the room opens its own stream (never two streams at once).
  const join = () => {
    saveJoinInfo({ ...info, ...lobby.preview.choice() });
    lobby.preview.dispose();
    onJoin();
  };

  const others = peek.people;
  const target = pickTargetLanguage(info.language, others);
  const taken = nameInUse(info.name, others);
  // Full for a newcomer; someone already listed under this name is rejoining, not taking a seat.
  const full = !peek.ended && roomIsFull(others) && !taken;

  return (
    <div className="ready-page">
      <header className="ready-top">
        <Link href="/" className="ready-brand" aria-label="Meeting Translate, home">
          <BrandMark />
          <span>Meeting Translate</span>
        </Link>
      </header>

      <main className="ready-main">
        <div className="lobby-col">
          <LobbyPreview preview={lobby.preview} state={lobby.state} name={info.name} />
          <PipelineCheck
            language={info.language}
            targetLanguage={target}
            onPassedChange={onPassedChange}
          />
        </div>

        <aside aria-labelledby="ready-title" className="ready-card ready-join">
          <p className="ready-room">
            <span className="ready-room-label">Room</span>
            <span className="ready-room-name">{info.roomId}</span>
          </p>
          <h1 id="ready-title" className="ready-h1">
            Ready to join?
          </h1>

          <div className="ready-who">
            <h2 className="ready-who-title">Already here</h2>
            {peek.status === "error" ? (
              <p className="ready-who-empty">We could not check who is in the room.</p>
            ) : peek.status === "loading" ? (
              <p className="ready-who-empty">Looking&hellip;</p>
            ) : peek.ended ? (
              <p role="alert" className="ready-who-empty ready-who-bad">
                This meeting has ended. Go back and use a new room name.
              </p>
            ) : others.length === 0 ? (
              <p className="ready-who-empty">Nobody yet. You will be the first.</p>
            ) : (
              <ul className="ready-people" data-testid="people">
                {others.map((p) => (
                  <li key={p.name}>
                    <SpeakerChip name={p.name} size="sm" />
                    <span className="ready-person">{p.name}</span>
                    <span className="ready-person-lang">reads {languageLabel(p.language)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <p className="ready-you">
            <SpeakerChip name={info.name} own size="sm" />
            <span className="ready-person">{info.name}</span>
            <span className="ready-person-lang">you read {languageLabel(info.language)}</span>
          </p>
          {taken ? (
            <p role="alert" className="ready-warn" data-testid="name-taken">
              Someone here already uses the name {info.name}.{" "}
              <Link href={`/?room=${encodeURIComponent(info.roomId)}`} className="ready-link">
                Pick another name
              </Link>
            </p>
          ) : null}

          {full ? (
            <p role="alert" className="ready-warn" data-testid="room-full">
              This room is full ({others.length} of {ROOM_CAPACITY} seats taken). Try again in a minute, or{" "}
              <Link href="/" className="ready-link">
                pick another room
              </Link>
              .
            </p>
          ) : null}

          <div className="ready-actions">
            <button
              type="button"
              className="ready-btn ready-btn-main"
              onClick={join}
              disabled={full}
              data-passed={passed && !full}
            >
              Join now
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 10h12M11 5l5 5-5 5" />
              </svg>
            </button>
            {passed || full ? null : (
              <button type="button" className="ready-skip" onClick={join}>
                Skip test
              </button>
            )}
          </div>
          <p className="ready-fine">Audio is never stored. Your test sentence is not shown to the room.</p>
        </aside>
      </main>
    </div>
  );
}
