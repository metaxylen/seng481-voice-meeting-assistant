"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { JoinQr } from "@/components/JoinQr";
import { ReactionLayer, type ReactionLayerHandle } from "@/components/ReactionLayer";
import { speakerTint, TINT_TEXT } from "@/components/SpeakerChip";
import { buildListenUrl, displayUrl } from "@/lib/invite";
import { languageLabel } from "@/lib/languages";
import {
  audienceParts,
  captionColumns,
  captionTier,
  choosePair,
  isListening,
  nextPair,
  roomLanguages,
  visibleCaptions,
  type Pair,
} from "@/lib/stage";
import { useOrigin, usePrefersReducedMotion } from "@/lib/useOrigin";
import { speakingLabel, visibleSpeakers } from "@/lib/speaking";
import { useViewerSocket } from "@/lib/useViewerSocket";

const HISTORY = 2; // lines of history above the live caption
const LISTENING_AFTER_MS = 7000;

/** The projector page (T-39): giant captions, two languages side by side, live audience counter. */
export function StageScreen({ roomId }: { roomId: string }) {
  const reducedMotion = usePrefersReducedMotion();
  const layer = useRef<ReactionLayerHandle>(null);
  const room = useViewerSocket({
    roomId,
    name: "Stage",
    language: "en", // the stage reads every room language; this one only fills the form
    role: "stage",
    onReaction: (counts) => layer.current?.push(counts),
  });

  // A clock for the "listening" pulse. It starts at 0 (no clock read while rendering) and
  // ticks every second; with 0, `isListening` only says "listening" for a room with no captions.
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const t = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, []);

  const languages = useMemo(
    () => roomLanguages(room.participants, room.audience.byLanguage),
    [room.participants, room.audience.byLanguage],
  );
  const speakerLanguages = useMemo(
    () => room.participants.map((p) => p.language),
    [room.participants],
  );
  const [chosen, setChosen] = useState<Pair | null>(null);
  const pair = choosePair(languages, speakerLanguages, chosen);

  const origin = useOrigin();
  const listenUrl = origin ? buildListenUrl(origin, roomId) : "";
  const shown = visibleCaptions(room.captions, HISTORY + 1);
  const live = shown[shown.length - 1];
  const listening = !room.ended && isListening(room.captions, now, LISTENING_AFTER_MS);
  const talking = room.ended ? [] : visibleSpeakers(room.speakers, null, now);
  const talkingLabel = speakingLabel(talking.map((s) => s.name));
  const parts = audienceParts(room.audience.byLanguage, languageLabel);
  const connected = room.status === "open";

  return (
    <div className="stage" data-reduced={reducedMotion ? "true" : "false"}>
      <div className="st-glow" aria-hidden="true" />

      <header className="st-top">
        <div className="st-brand">
          <BrandMark className="st-mark" />
          <span className="st-room">{roomId}</span>
          <span className="st-live" data-state={room.status}>
            <i aria-hidden="true" />
            {room.ended ? "Ended" : room.status === "open" ? "Live" : "Connecting…"}
          </span>
        </div>
        {pair && pair.length === 2 && languages.length > 2 ? (
          <button
            type="button"
            className="st-pair"
            onClick={() => setChosen(nextPair(languages, pair))}
            aria-label={`Showing ${languageLabel(pair[0])} and ${languageLabel(pair[1])}. Switch languages`}
          >
            <span>{pair[0].toUpperCase()}</span>
            <i aria-hidden="true">⇄</i>
            <span>{pair[1].toUpperCase()}</span>
          </button>
        ) : null}
      </header>

      <main className="st-main" aria-live="polite" aria-label="Live captions">
        {live && pair ? (
          <div className="st-stack">
            {shown.map((c, i) => {
              const role = i === shown.length - 1 ? "live" : "hist";
              const columns = captionColumns(c, pair);
              const tint = TINT_TEXT[speakerTint(c.speakerName)];
              return (
                <article
                  key={c.id}
                  className="st-item"
                  data-role={role}
                  data-age={shown.length - 1 - i}
                  data-tier={captionTier(columns)}
                >
                  <div className="st-speaker">
                    <span className={`st-dot ${tint}`} aria-hidden="true" />
                    <span className={`st-name ${tint}`}>{c.speakerName}</span>
                    {role === "live" && !listening ? <span className="st-now">speaking</span> : null}
                  </div>
                  <div className="st-cols" data-count={columns.length}>
                    {columns.map((col) => (
                      <section key={col.language} className="st-col" data-spoken={col.spoken}>
                        <h2 className="st-lang">
                          {languageLabel(col.language)}
                          <span>{col.spoken ? "spoken" : "translated"}</span>
                        </h2>
                        <p className="st-text" lang={col.language}>
                          {col.text}
                        </p>
                      </section>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="st-empty">
            <span className="st-bars" aria-hidden="true">
              <i /><i /><i /><i /><i />
            </span>
            <p className="st-empty-title">
              {room.ended
                ? "The meeting has ended"
                : connected
                  ? "Waiting for the first words"
                  : "Connecting to the room"}
            </p>
            <p className="st-empty-sub">
              {room.ended
                ? "Thank you for listening."
                : connected
                  ? "Scan the code to read along in your language."
                  : "The captions start as soon as the connection is up."}
            </p>
          </div>
        )}

        {talking.length > 0 ? (
          <div className="st-listening st-talking" role="status">
            <span className="st-bars" aria-hidden="true">
              <i /><i /><i /><i /><i />
            </span>
            {talkingLabel}
          </div>
        ) : live && listening ? (
          <div className="st-listening" role="status">
            <span className="st-bars" aria-hidden="true">
              <i /><i /><i /><i /><i />
            </span>
            Listening
          </div>
        ) : null}
      </main>

      <footer className="st-bottom">
        {listenUrl ? (
          <div className="st-join">
            <JoinQr url={listenUrl} size={200} showUrl={false} />
            <p className="st-join-copy">
              <b>Read along on your phone</b>
              <span>Scan, pick a language, read. No app needed.</span>
              <code className="st-join-url">{displayUrl(listenUrl)}</code>
            </p>
          </div>
        ) : (
          <div />
        )}
        <div className="st-audience" aria-live="polite">
          {parts.length > 0 ? (
            <p className="st-count">
              {parts.map((p, i) => (
                <span key={p.code} className="st-count-part">
                  <b key={p.count} className="st-num">
                    {p.count}
                  </b>{" "}
                  {i === 0 ? `reading in ${p.label}` : `in ${p.label}`}
                  {i < parts.length - 1 ? <i className="st-sep" aria-hidden="true">·</i> : null}
                </span>
              ))}
            </p>
          ) : connected ? (
            <p className="st-count st-count-empty">Nobody has joined from a phone yet</p>
          ) : null}
          {room.audience.total > 0 ? (
            <p className="st-total">
              {room.audience.total} {room.audience.total === 1 ? "person" : "people"} reading live
            </p>
          ) : null}
        </div>
      </footer>

      <ReactionLayer ref={layer} reducedMotion={reducedMotion} />
    </div>
  );
}
