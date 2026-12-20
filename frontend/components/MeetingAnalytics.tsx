"use client";

import { createContext, useContext, useMemo, type CSSProperties, type ReactNode } from "react";
import "@/app/analytics.css";
import { assignTints, SpeakerChip, speakerTint, TINT_TEXT, type SpeakerTint } from "@/components/SpeakerChip";
import { TINT_VAR } from "@/components/cinema/tint";
import {
  clockParts,
  computeAnalytics,
  formatClock,
  formatSeconds,
  paceShape,
  percentages,
  secondsParts,
  type MeetingAnalytics as Analytics,
  type SpeakerTalk,
} from "@/lib/analytics";
import { languageLabel } from "@/lib/languages";
import type { SubtitleLine } from "@/lib/roomState";

/** Each speaker's colour, different for everyone: shared by the donut, legend, names and pace strips. */
const TintsContext = createContext<Map<string, SpeakerTint>>(new Map());

function useTint() {
  const tints = useContext(TintsContext);
  return (sp: { name: string; own: boolean }): SpeakerTint => tints.get(sp.name) ?? speakerTint(sp.name, sp.own);
}
const langColour = (index: number) => `var(--an-lang-${Math.min(index, 3)})`;

/** The first step number of the analytics: the recap's own sequence ends at 9. */
const FIRST_STEP = 10;

const vars = (v: Record<string, string | number>) => v as CSSProperties;

/** A whole number that counts up (CSS only, see `.count` in globals.css). */
function Num({ value, i, pad }: { value: number; i: number; pad?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`count ${pad ? "count-pad" : ""}`}
      style={vars({ "--i": i, "--to": value })}
    />
  );
}

function Clock({ sec, i }: { sec: number; i: number }) {
  const { minutes, seconds } = clockParts(sec);
  return (
    <>
      <span className="sr-only">{formatClock(sec)}</span>
      <Num value={minutes} i={i} />
      <span aria-hidden="true">:</span>
      <Num value={seconds} i={i} pad />
    </>
  );
}

const labelClass = "font-display text-sm font-semibold uppercase tracking-[0.14em] text-muted";
const bigNumber =
  "font-display text-[3.5rem] font-semibold leading-none tracking-tight tabular-nums text-fg sm:text-[4.5rem]";
const note = "text-sm leading-snug text-muted";

function Card({
  i,
  className = "",
  label,
  aside,
  children,
}: {
  i: number;
  className?: string;
  label: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className={`recap-in flex min-w-0 flex-col gap-5 rounded-2xl border border-line bg-surface p-5 sm:p-6 ${className}`}
      style={vars({ "--i": i })}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 className={labelClass}>{label}</h3>
        {aside ? <span className="text-sm text-muted">{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}

function Who({ sp }: { sp: Pick<SpeakerTalk, "name" | "own"> }) {
  const tint = useTint()(sp);
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <SpeakerChip name={sp.name} own={sp.own} size="sm" tint={tint} />
      <span className={`truncate font-bold ${TINT_TEXT[tint]}`}>
        {sp.name}
        {sp.own ? " (you)" : ""}
      </span>
    </span>
  );
}

/* ---- Talk time: a donut in each speaker's colour, the estimated total in the middle ---- */

const R = 80;
const C = 2 * Math.PI * R;

function Donut({ speakers, total, i }: { speakers: SpeakerTalk[]; total: number; i: number }) {
  const tintOf = useTint();
  const gap = speakers.length > 1 ? 3 : 0;
  // Where each segment begins along the ring: the lengths of those before it.
  const starts = speakers.map((_, j) => speakers.slice(0, j).reduce((sum, s) => sum + s.share * C, 0));
  return (
    <div className="relative mx-auto size-[13.5rem] shrink-0 sm:size-[15rem]">
      <svg viewBox="0 0 200 200" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="100" cy="100" r={R} fill="none" stroke="var(--raised)" strokeWidth="24" />
        {speakers.map((sp, j) => {
          const len = sp.share * C;
          const visible = Math.max(0, len - gap);
          const offset = -starts[j];
          return (
            <circle
              key={sp.name}
              className="an-donut-seg"
              cx="100"
              cy="100"
              r={R}
              fill="none"
              stroke={TINT_VAR[tintOf(sp)]}
              strokeWidth="24"
              strokeDasharray={`${visible} ${C - visible}`}
              strokeDashoffset={offset}
              style={vars({ "--c": C, "--i": i, "--j": j })}
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
        <span className="font-display text-5xl font-semibold leading-none tabular-nums sm:text-6xl">
          <Clock sec={total} i={i} />
        </span>
        <span className="text-sm text-muted">spoken</span>
      </div>
    </div>
  );
}

function TalkTime({ a, i }: { a: Analytics; i: number }) {
  const tintOf = useTint();
  const pct = percentages(a.speakers.map((s) => s.share));
  return (
    <Card i={i} label="Talk time" aside="estimated from words" className="sm:col-span-2 lg:col-span-5">
      <Donut speakers={a.speakers} total={a.totalTalkSec} i={i} />
      <ul className="flex flex-col divide-y divide-line">
        {a.speakers.map((sp, idx) => (
          <li key={sp.name} className="flex items-center gap-3 py-2.5">
            <span
              aria-hidden="true"
              className="size-3 shrink-0 rounded-[3px]"
              style={{ background: TINT_VAR[tintOf(sp)] }}
            />
            <Who sp={sp} />
            <span className="ml-auto flex shrink-0 items-baseline gap-3 tabular-nums">
              <span className="text-sm text-muted">{formatClock(sp.talkSec)}</span>
              <span className="w-12 text-right font-display text-2xl font-semibold leading-none">
                {pct[idx]}%
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ---- Pace: sentences per minute across the meeting, with who spoke when beneath it ---- */

const PLOT_COLS = "grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 sm:grid-cols-[6.5rem_minmax(0,1fr)]";
const PLOT_ROWS = "grid-rows-[minmax(11rem,1fr)_auto_auto]";

function Pace({ a, i }: { a: Analytics; i: number }) {
  const tintOf = useTint();
  const { pace, durationSec } = a;
  const shape = useMemo(() => paceShape(pace, durationSec), [pace, durationSec]);
  const short = durationSec < 30;
  const aside = short
    ? `${pace.sentences} ${pace.sentences === 1 ? "sentence" : "sentences"}`
    : `${pace.avgPerMinute.toFixed(1)} per minute on average`;
  const summary = short
    ? `${pace.sentences} sentences in ${formatClock(durationSec)}.`
    : `${pace.avgPerMinute.toFixed(1)} sentences per minute on average, up to ${Math.round(pace.peakPerMinute)} at the busiest.`;
  const mid = durationSec / 2;
  return (
    <Card i={i} label="Pace" aside={aside} className="sm:col-span-2 lg:col-span-7">
      <p className="-mt-3 text-sm text-muted">Sentences per minute, over the length of the meeting</p>
      <div role="img" aria-label={summary} className="flex flex-1 flex-col">
        <div className={`${PLOT_COLS} ${PLOT_ROWS} flex-1`}>
          {/* The scale: top, half and zero. */}
          <div aria-hidden="true" className="relative text-right text-xs tabular-nums text-muted">
            <span className="absolute right-0 top-2 -translate-y-1/2">{shape.yMax}</span>
            <span className="absolute right-0 top-[calc(0.5rem+(100%-0.5rem)/2)] -translate-y-1/2">
              {Number.isInteger(shape.yMax / 2) ? shape.yMax / 2 : (shape.yMax / 2).toFixed(1)}
            </span>
            <span className="absolute bottom-0 right-0 translate-y-1/2">0</span>
          </div>
          <div aria-hidden="true" className="relative">
            <div className="absolute inset-x-0 bottom-0 top-2">
              <div className="an-reveal absolute inset-0" style={vars({ "--i": i })}>
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="size-full overflow-visible">
                  {[0, 50, 100].map((y) => (
                    <line
                      key={y}
                      x1="0"
                      x2="100"
                      y1={y}
                      y2={y}
                      stroke="var(--line)"
                      strokeWidth="1"
                      strokeDasharray={y === 100 ? undefined : "2 4"}
                      className="an-stroke"
                    />
                  ))}
                  <path d={shape.area} fill="var(--amber)" fillOpacity="0.2" />
                  <path
                    d={shape.line}
                    fill="none"
                    stroke="var(--amber)"
                    strokeWidth="3"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    className="an-stroke"
                  />
                </svg>
              </div>
              {shape.peak ? (
                <span
                  className="an-pop absolute size-3.5 rounded-full border-[3px] border-amber bg-surface"
                  style={vars({ left: `${shape.peak.x}%`, top: `${shape.peak.y}%`, "--i": i })}
                />
              ) : null}
            </div>
          </div>

          {/* Who spoke when: one thin strip per person on the same time axis. */}
          <div className="col-span-2 mt-7 flex flex-col gap-2" aria-hidden="true">
            {a.speakers.map((sp, j) => (
              <div key={sp.name} className={`${PLOT_COLS} items-center`}>
                <span className={`truncate text-right text-xs font-bold ${TINT_TEXT[tintOf(sp)]}`}>
                  {sp.name}
                </span>
                <span className="an-reveal relative block h-3.5 rounded-full bg-raised" style={vars({ "--i": i + j * 0.2 })}>
                  {sp.segments.map((seg, k) => {
                    const left = durationSec > 0 ? (seg.start / durationSec) * 100 : 0;
                    const width = durationSec > 0 ? ((seg.end - seg.start) / durationSec) * 100 : 100;
                    return (
                      <span
                        key={k}
                        className="absolute inset-y-0 block min-w-[3px] rounded-full"
                        style={{
                          left: `${Math.min(left, 99)}%`,
                          width: `${Math.max(width, 0.8)}%`,
                          background: TINT_VAR[tintOf(sp)],
                        }}
                      />
                    );
                  })}
                </span>
              </div>
            ))}
          </div>

          <div />
          <div className="relative mt-0.5 h-5 text-xs tabular-nums text-muted">
            <span className="absolute left-0">0:00</span>
            {durationSec >= 20 ? <span className="absolute left-1/2 -translate-x-1/2">{formatClock(mid)}</span> : null}
            <span className="absolute right-0">{formatClock(durationSec)}</span>
          </div>
        </div>
      </div>
    </Card>
  );
}

/* ---- The four numbers ---- */

function Languages({ a, i }: { a: Analytics; i: number }) {
  const pct = percentages(a.languages.map((l) => l.share));
  return (
    <Card i={i} label="Languages" aside={a.languages.length === 1 ? "one language" : `${a.languages.length} spoken`} className="lg:col-span-3">
      <div aria-hidden="true" className="flex h-12 gap-[3px] overflow-hidden rounded-xl">
        {a.languages.map((l, idx) => (
          <span
            key={l.code}
            className="an-grow block h-full min-w-1.5"
            style={vars({ flex: `${l.share} 1 0`, background: langColour(idx), "--i": i, "--j": idx })}
          />
        ))}
      </div>
      <ul className="flex flex-col gap-3">
        {a.languages.map((l, idx) => (
          <li key={l.code} className="flex items-center gap-3">
            <span aria-hidden="true" className="size-3 shrink-0 rounded-[3px]" style={{ background: langColour(idx) }} />
            <span className="font-display text-3xl font-semibold leading-none tracking-tight">{l.code.toUpperCase()}</span>
            <span className="min-w-0 truncate text-sm text-muted">{languageLabel(l.code)}</span>
            <span className="ml-auto font-display text-3xl font-semibold leading-none tabular-nums">
              <span className="sr-only">{pct[idx]}%</span>
              <Num value={pct[idx]} i={i} />
              <span aria-hidden="true">%</span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Monologue({ a, i }: { a: Analytics; i: number }) {
  const m = a.monologue;
  return (
    <Card i={i} label="Longest monologue" className="lg:col-span-3">
      {m ? (
        <>
          <p className={bigNumber}>
            <Clock sec={m.sec} i={i} />
          </p>
          <div className="mt-auto flex flex-col gap-2">
            <Who sp={m} />
            <p className={note}>
              {m.words} {m.words === 1 ? "word" : "words"} in a row, with nobody else speaking
            </p>
          </div>
        </>
      ) : (
        <p className={note}>Nobody spoke yet.</p>
      )}
    </Card>
  );
}

function Translations({ a, i }: { a: Analytics; i: number }) {
  return (
    <Card i={i} label="Translations" className="lg:col-span-3">
      <p className={bigNumber}>
        <span className="sr-only">{a.translations}</span>
        <Num value={a.translations} i={i} />
      </p>
      <p className={`${note} mt-auto`}>
        {a.translations === 1 ? "sentence" : "sentences"} translated into your language
      </p>
    </Card>
  );
}

function Latency({ a, i }: { a: Analytics; i: number }) {
  const l = a.latency;
  if (!l) {
    return (
      <Card i={i} label="Translation time" className="lg:col-span-3">
        <p className={bigNumber}>
          <span aria-hidden="true">-</span>
          <span className="sr-only">No timing data</span>
        </p>
        <p className={`${note} mt-auto`}>No translated sentence carried timing data.</p>
      </Card>
    );
  }
  const { whole, tenth } = secondsParts(l.avgMs);
  const parts = [
    { key: "stt", label: "Speech to text", ms: l.avgSttMs, colour: "var(--amber)" },
    { key: "tr", label: "Translation", ms: l.avgTranslateMs, colour: "var(--an-lang-0)" },
  ];
  const sum = parts.reduce((s, p) => s + p.ms, 0) || 1;
  return (
    <Card i={i} label="Translation time" className="lg:col-span-3">
      <p className={bigNumber}>
        <span className="sr-only">{formatSeconds(l.avgMs)}</span>
        <Num value={whole} i={i} />
        <span aria-hidden="true">.</span>
        <Num value={tenth} i={i} />
        <span aria-hidden="true" className="ml-1 text-[0.45em] font-semibold text-muted">
          s
        </span>
      </p>
      <div className="mt-auto flex flex-col gap-3">
        <div aria-hidden="true" className="flex h-3 gap-[3px] overflow-hidden rounded-full">
          {parts.map((p, j) => (
            <span
              key={p.key}
              className="an-grow block h-full min-w-1"
              style={vars({ flex: `${p.ms / sum} 1 0`, background: p.colour, "--i": i, "--j": j })}
            />
          ))}
        </div>
        <ul className="flex flex-col gap-1 text-sm">
          {parts.map((p) => (
            <li key={p.key} className="flex items-center gap-2 text-muted">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-[3px]" style={{ background: p.colour }} />
              {p.label}
              <span className="ml-auto tabular-nums text-soft">{formatSeconds(p.ms)}</span>
            </li>
          ))}
        </ul>
        <p className={note}>
          average per sentence, across {l.samples} {l.samples === 1 ? "translation" : "translations"}
        </p>
      </div>
    </Card>
  );
}

export function MeetingAnalytics({ lines, className = "" }: { lines: SubtitleLine[]; className?: string }) {
  const a = useMemo(() => computeAnalytics(lines), [lines]);
  const tints = useMemo(() => assignTints(a?.speakers ?? []), [a]);
  if (!a) return null;
  const i = FIRST_STEP;
  return (
    <TintsContext.Provider value={tints}>
    <section aria-labelledby="analytics-title" className={`an flex flex-col gap-6 ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-line pb-3">
        <h2 id="analytics-title" className="font-display text-sm font-semibold uppercase tracking-[0.16em] text-muted">
          Meeting analytics
        </h2>
        <p className="text-sm text-muted">Talk time and monologues are estimated from the words spoken.</p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12 lg:gap-5">
        <TalkTime a={a} i={i} />
        <Pace a={a} i={i + 1} />
        <Languages a={a} i={i + 3} />
        <Monologue a={a} i={i + 4} />
        <Translations a={a} i={i + 5} />
        <Latency a={a} i={i + 6} />
      </div>
    </section>
    </TintsContext.Provider>
  );
}
