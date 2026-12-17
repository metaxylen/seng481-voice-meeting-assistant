"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

// The home screen's hero: the product working. Serenay speaks Turkish and Mark reads her words in
// English as they come in; then Mark answers in English and Serenay reads it in Turkish. A single
// clock drives everything, so the pause button and reduced motion are one switch each.

type Pane = "tr" | "en";

type Cue = {
  pane: Pane;
  /** "say": the original words fade in as spoken. "read": the translation types itself in. */
  kind: "say" | "read";
  text: string;
  start: number;
  /** Milliseconds per word ("say") or per character ("read"). */
  step: number;
  /** Language pair label shown on translated lines. */
  tag?: string;
};

const CUES: Cue[] = [
  { pane: "tr", kind: "say", start: 700, step: 230, text: "Başlayalım. Önce rakamlara bakalım." },
  { pane: "en", kind: "read", start: 2800, step: 40, tag: "Türkçe → English", text: "Let’s start. Numbers first." },
  { pane: "en", kind: "say", start: 5600, step: 210, text: "Sounds good. I’ll share the dashboard." },
  { pane: "tr", kind: "read", start: 7950, step: 40, tag: "English → Türkçe", text: "Güzel. Panoyu ben paylaşacağım." },
];

/** When each light crosses the bridge (from the pane that spoke to the pane that reads). */
const PULSES = [
  { at: 2150, dir: "ltr" },
  { at: 7300, dir: "rtl" },
] as const;

const HOLD_UNTIL = 12400; // everything is on screen, the viewer gets time to read it
const FADE_MS = 700;
const LOOP_MS = HOLD_UNTIL + FADE_MS + 500;

const wordsOf = (text: string) => text.split(" ");

function cueEnd(cue: Cue): number {
  const n = cue.kind === "say" ? wordsOf(cue.text).length : cue.text.length;
  return cue.start + n * cue.step;
}

type View = {
  /** Visible words ("say") or characters ("read") per cue; -1 = not started. */
  shown: number[];
  /** Which pane has its mic open right now. */
  speaking: Pane | null;
  /** Index of the pulse in flight (changes restart its animation), or -1. */
  pulse: number;
  fading: boolean;
};

const FULL: View = {
  shown: CUES.map((c) => (c.kind === "say" ? wordsOf(c.text).length : c.text.length)),
  speaking: null,
  pulse: -1,
  fading: false,
};

function viewAt(t: number): View {
  const shown = CUES.map((c) => {
    if (t < c.start) return -1;
    const n = Math.floor((t - c.start) / c.step) + 1;
    const max = c.kind === "say" ? wordsOf(c.text).length : c.text.length;
    return Math.min(n, max);
  });
  const talking = CUES.find((c) => c.kind === "say" && t >= c.start - 200 && t < cueEnd(c) + 350);
  const pulse = PULSES.findIndex((p) => t >= p.at && t < p.at + 760);
  return { shown, speaking: talking ? talking.pane : null, pulse, fading: t >= HOLD_UNTIL };
}

const viewKey = (v: View) => `${v.shown.join(",")}|${v.speaking}|${v.pulse}|${v.fading}`;

// Module scope on purpose: the loop clock survives the effect re-running on pause and resume.
const clock = { t: 0 };

const query = "(prefers-reduced-motion: reduce)";
function subscribeMotion(onChange: () => void) {
  const mq = window.matchMedia(query);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
type Motion = "pending" | "reduce" | "play";
const motionNow = (): Motion => (window.matchMedia(query).matches ? "reduce" : "play");

function Bars({ live }: { live: boolean }) {
  return (
    <span className={"hero-bars" + (live ? " is-live" : "")} aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

function Caption({ cue, shown }: { cue: Cue; shown: number }) {
  const started = shown >= 0;
  const typing = cue.kind === "read" && started && shown < cue.text.length;
  return (
    <div className={`hero-cap hero-cap-${cue.kind}`} data-on={started}>
      {cue.tag ? <span className="hero-tag">{cue.tag}</span> : null}
      <p lang={cue.pane}>
        {cue.kind === "say" ? (
          wordsOf(cue.text).map((w, i) => (
            <span key={i} className="hero-word" data-on={i < shown}>
              {w}{" "}
            </span>
          ))
        ) : (
          <>
            <span>{cue.text.slice(0, Math.max(shown, 0))}</span>
            {typing ? <span className="hero-caret" /> : null}
            <span className="hero-rest">{cue.text.slice(Math.max(shown, 0))}</span>
          </>
        )}
      </p>
    </div>
  );
}

function Person({ name, language, pane, view }: { name: string; language: string; pane: Pane; view: View }) {
  const live = view.speaking === pane;
  return (
    <div className="hero-who">
      <span className={`hero-avatar hero-avatar-${pane}`} aria-hidden="true">
        {name[0]}
      </span>
      <span className="hero-name">{name}</span>
      <span className="hero-lang">{language}</span>
      <span className="hero-mic" data-on={live}>
        <Bars live={live} />
        Mic on
      </span>
    </div>
  );
}

export function HeroDemo() {
  const motion = useSyncExternalStore<Motion>(subscribeMotion, motionNow, () => "pending");
  const [view, setView] = useState<View>(() => viewAt(0));
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (motion !== "play") return;
    if (paused) return;
    let raf = 0;
    let last = performance.now();
    // The clock survives pauses: it resumes where it stopped instead of restarting the loop.
    let t = clock.t;
    let key = "";
    const frame = (now: number) => {
      t = (t + Math.min(now - last, 100)) % LOOP_MS;
      last = now;
      clock.t = t;
      const next = viewAt(t);
      const k = viewKey(next);
      if (k !== key) {
        key = k;
        setView(next);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [motion, paused]);

  const shown = motion === "reduce" ? FULL : motion === "play" ? view : FULL;
  const pulse = motion === "play" ? shown.pulse : -1;

  return (
    <section className="hero-stage" data-ready={motion !== "pending"} aria-label="Live translation demo">
      <p className="sr-only">
        Demo: Serenay speaks Turkish and Mark reads her words in English as live subtitles. Then Mark
        answers in English and Serenay reads it in Turkish.
      </p>
      <div className="hero-glow" aria-hidden="true" />
      <div className="hero-panes" data-fading={shown.fading} aria-hidden="true">
        <div className="hero-pane" data-active={shown.speaking === "tr" || shown.pulse === 1}>
          <Person name="Serenay" language="Türkçe" pane="tr" view={shown} />
          <div className="hero-caps">
            <Caption cue={CUES[0]} shown={shown.shown[0]} />
            <Caption cue={CUES[3]} shown={shown.shown[3]} />
          </div>
        </div>

        <div className="hero-bridge">
          <span className="hero-wire" />
          {pulse >= 0 ? <span key={pulse} className={`hero-pulse hero-pulse-${PULSES[pulse].dir}`} /> : null}
        </div>

        <div className="hero-pane" data-active={shown.speaking === "en" || shown.pulse === 0}>
          <Person name="Mark" language="English" pane="en" view={shown} />
          <div className="hero-caps">
            <Caption cue={CUES[1]} shown={shown.shown[1]} />
            <Caption cue={CUES[2]} shown={shown.shown[2]} />
          </div>
        </div>
      </div>
      {motion === "play" ? (
        <button
          type="button"
          className="hero-pause"
          aria-label={paused ? "Play the demo" : "Pause the demo"}
          aria-pressed={paused}
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? (
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M5 3.2v9.6L12.6 8z" fill="currentColor" />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4.5 3h2.4v10H4.5zM9.1 3h2.4v10H9.1z" fill="currentColor" />
            </svg>
          )}
          <span aria-hidden="true">{paused ? "Play" : "Pause"}</span>
        </button>
      ) : null}
    </section>
  );
}
