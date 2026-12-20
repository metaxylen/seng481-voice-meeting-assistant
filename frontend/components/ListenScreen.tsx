"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BrandMark } from "@/components/BrandMark";
import { Reactions } from "@/components/Reactions";
import { speakerTint, TINT_TEXT } from "@/components/SpeakerChip";
import { LANGUAGES, languageLabel } from "@/lib/languages";
import type { StageCaption } from "@/lib/stage";
import { useViewerSocket } from "@/lib/useViewerSocket";

type Choice = { language: string; name: string };

const noopSubscribe = () => () => {};
const storeKey = (roomId: string) => `listen:${roomId}`;

function readStored(roomId: string): string {
  try {
    return sessionStorage.getItem(storeKey(roomId)) ?? "";
  } catch {
    return "";
  }
}

function parseChoice(raw: string): Choice | null {
  try {
    const v = JSON.parse(raw) as Partial<Choice>;
    if (typeof v.language === "string" && typeof v.name === "string") {
      return { language: v.language, name: v.name };
    }
  } catch {
    // nothing stored
  }
  return null;
}

const BUTTONS = LANGUAGES.map((l) => ({
  ...l,
  hint: { tr: "Turkish", en: "English", de: "German" }[l.code] ?? l.label,
}));

/** The audience page on a phone (T-40): pick a language, then read the meeting live. */
export function ListenScreen({ roomId }: { roomId: string }) {
  const raw = useSyncExternalStore(
    noopSubscribe,
    () => readStored(roomId),
    () => null,
  );
  // `undefined`: follow what is stored; `null`: the person pressed "change language".
  const [override, setOverride] = useState<Choice | null | undefined>(undefined);
  const stored = raw ? parseChoice(raw) : null;
  const choice = override === undefined ? stored : override;

  function choose(next: Choice) {
    try {
      sessionStorage.setItem(storeKey(roomId), JSON.stringify(next));
    } catch {
      // Private mode: the page still works, it just forgets after a reload.
    }
    setOverride(next);
  }
  function change() {
    try {
      sessionStorage.removeItem(storeKey(roomId));
    } catch {
      // ignore
    }
    setOverride(null);
  }

  if (raw === null) return <main className="ls ls-pick" aria-busy="true" />;
  if (!choice) return <Picker roomId={roomId} onChoose={choose} />;
  return <LiveListen key={choice.language} roomId={roomId} choice={choice} onChange={change} />;
}

function Picker({ roomId, onChoose }: { roomId: string; onChoose: (c: Choice) => void }) {
  const [name, setName] = useState("");
  return (
    <main className="ls ls-pick">
      <div className="ls-glow" aria-hidden="true" />
      <header className="ls-brand">
        <BrandMark />
        <span>Meeting Translate</span>
      </header>
      <section className="ls-pick-body">
        <p className="ls-room-chip">
          <i aria-hidden="true" />
          Live now · {roomId}
        </p>
        <h1 className="ls-title">Read the talk in your language</h1>
        <p className="ls-sub">Pick a language. Captions start right away.</p>

        <div className="ls-langs" role="group" aria-label="Choose your language">
          {BUTTONS.map((l) => (
            <button
              key={l.code}
              type="button"
              className="ls-lang"
              onClick={() => onChoose({ language: l.code, name: name.trim().slice(0, 30) })}
            >
              <span className="ls-lang-code">{l.code.toUpperCase()}</span>
              <span className="ls-lang-text">
                <b>{l.label}</b>
                <span>{l.hint}</span>
              </span>
              <span className="ls-lang-go" aria-hidden="true">→</span>
            </button>
          ))}
        </div>

        <label className="ls-name">
          <span>Your name <em>(optional)</em></span>
          <input
            value={name}
            maxLength={30}
            autoComplete="given-name"
            placeholder="Shown to nobody but the room"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <p className="ls-foot">No microphone, no account. You only read.</p>
      </section>
    </main>
  );
}

function CaptionRow({
  caption,
  language,
  newest,
  showOriginal,
}: {
  caption: StageCaption;
  language: string;
  newest: boolean;
  showOriginal: boolean;
}) {
  const text = caption.texts[language] ?? "";
  const original =
    caption.sourceLanguage !== language ? (caption.texts[caption.sourceLanguage] ?? "") : "";
  return (
    <li className="ls-cap" data-newest={newest}>
      <span className={`ls-cap-who ${TINT_TEXT[speakerTint(caption.speakerName)]}`}>
        {caption.speakerName}
      </span>
      <p className="ls-cap-text" lang={language}>
        {text}
      </p>
      {showOriginal && original ? (
        <p className="ls-cap-orig" lang={caption.sourceLanguage}>
          {original}
        </p>
      ) : null}
    </li>
  );
}

function LiveListen({
  roomId,
  choice,
  onChange,
}: {
  roomId: string;
  choice: Choice;
  onChange: () => void;
}) {
  const room = useViewerSocket({
    roomId,
    name: choice.name || "Guest",
    language: choice.language,
    role: "viewer",
  });
  const [showOriginal, setShowOriginal] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [room.captions.length, showOriginal, room.ended]);

  function onScroll() {
    const el = scroller.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  }

  // A meeting that ended before this phone joined is refused with `meeting_ended`: that is an
  // ended meeting, not a broken connection, so it gets no "Try again".
  const ended = room.ended || room.error?.code === "meeting_ended";
  const fatal = room.status === "closed" && !ended;
  const online = room.status === "open" && room.joined;
  const caps = room.captions.filter((c) => c.texts[choice.language]);
  const statusText = ended
    ? "Meeting ended"
    : fatal
      ? "Disconnected"
      : online
        ? `${room.audience.total || 1} reading`
        : "Reconnecting…";

  return (
    <main className="ls ls-live">
      <header className="ls-bar">
        <div className="ls-bar-left">
          <BrandMark className="ls-bar-mark" />
          <div className="ls-bar-text">
            <b>{roomId}</b>
            <span data-online={online && !ended}>
              <i aria-hidden="true" />
              {statusText}
            </span>
          </div>
        </div>
        <div className="ls-bar-right">
          <button
            type="button"
            className="ls-chip"
            aria-pressed={showOriginal}
            onClick={() => setShowOriginal((v) => !v)}
          >
            Original
          </button>
          <button type="button" className="ls-chip ls-chip-lang" onClick={onChange}>
            {languageLabel(choice.language)}
            <span aria-hidden="true">▾</span>
            <span className="sr-only">Change language</span>
          </button>
        </div>
      </header>

      <div
        ref={scroller}
        onScroll={onScroll}
        className="ls-scroll"
        role="log"
        aria-live="polite"
        aria-label="Live captions"
      >
        {caps.length === 0 ? (
          <div className="ls-wait">
            {ended ? null : (
              <span className="st-bars" aria-hidden="true">
                <i /><i /><i /><i /><i />
              </span>
            )}
            <p>
              {ended
                ? "This meeting has ended."
                : fatal
                  ? roomProblem(room.error?.code)
                  : "Waiting for the first words…"}
            </p>
            {ended ? <p>Thanks for reading along.</p> : null}
            {fatal ? (
              <button type="button" className="ls-retry" onClick={room.reconnect}>
                Try again
              </button>
            ) : null}
          </div>
        ) : (
          <ul className="ls-caps">
            {caps.map((c, i) => (
              <CaptionRow
                key={c.id}
                caption={c}
                language={choice.language}
                newest={i === caps.length - 1 && !ended}
                showOriginal={showOriginal}
              />
            ))}
          </ul>
        )}
        {room.ended ? (
          <section className="ls-ended">
            <h2>The meeting has ended</h2>
            {room.summary ? (
              <>
                <p>{room.summary.text}</p>
                {room.summary.action_items.length > 0 ? (
                  <ul>
                    {room.summary.action_items.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                ) : null}
              </>
            ) : (
              <p>Thanks for reading along.</p>
            )}
          </section>
        ) : null}
      </div>

      {ended ? null : (
        <footer className="ls-dock">
          <Reactions onReact={room.sendReaction} disabled={!online} />
        </footer>
      )}
    </main>
  );
}

function roomProblem(code: string | undefined): string {
  switch (code) {
    case "meeting_ended":
      return "This meeting has ended.";
    case "room_full_viewers":
      return "The room is full right now. Try again in a moment.";
    case "invalid_room_id":
      return "This room link does not look right.";
    default:
      return "Could not connect to the room.";
  }
}
