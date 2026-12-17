"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { PipelineCheck } from "@/components/PipelineCheck";
import { SpeakerChip } from "@/components/SpeakerChip";
import { languageLabel } from "@/lib/languages";
import { nameInUse, pickTargetLanguage } from "@/lib/precheck";
import type { JoinInfo } from "@/lib/session";
import { usePeek } from "@/lib/usePeek";

export function ReadyScreen({ info, onJoin }: { info: JoinInfo; onJoin(): void }) {
  const peek = usePeek(info.roomId);
  const [passed, setPassed] = useState(false);
  const onPassedChange = useCallback((value: boolean) => setPassed(value), []);

  const others = peek.people;
  const target = pickTargetLanguage(info.language, others);
  const taken = nameInUse(info.name, others);

  return (
    <div className="ready-page">
      <header className="ready-top">
        <Link href="/" className="ready-brand" aria-label="Meeting Translate, home">
          <BrandMark />
          <span>Meeting Translate</span>
        </Link>
      </header>

      <main className="ready-main">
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
              <p className="ready-who-empty">Cannot see who is here right now. You can still join.</p>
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

          <div className="ready-actions">
            <button type="button" className="ready-btn ready-btn-main" onClick={onJoin} data-passed={passed}>
              Join now
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 10h12M11 5l5 5-5 5" />
              </svg>
            </button>
            {passed ? null : (
              <button type="button" className="ready-skip" onClick={onJoin}>
                Skip test
              </button>
            )}
          </div>
          <p className="ready-fine">Audio is never stored. Your test sentence is not shown to the room.</p>
        </aside>

        <PipelineCheck
          language={info.language}
          targetLanguage={target}
          onPassedChange={onPassedChange}
        />
      </main>
    </div>
  );
}
