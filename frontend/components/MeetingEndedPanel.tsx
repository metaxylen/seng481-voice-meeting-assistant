"use client";

import { Fragment, useEffect, useMemo, useRef, type CSSProperties } from "react";
import { languageLabel } from "@/lib/languages";
import type { ParticipantInfo, SummaryMessage } from "@/lib/protocol";
import {
  computeMeetingStats,
  durationParts,
  formatDuration,
  formatLanguages,
  splitSentences,
} from "@/lib/recap";
import type { SubtitleLine } from "@/lib/roomState";
import { summaryLabel } from "@/lib/summaryLabel";

type Props = {
  summary: SummaryMessage | null;
  transcriptUrl: string;
  onLeave: () => void;
  /** The room name shown under the title. */
  roomId?: string;
  /** What the room holds; the recap numbers are computed from these. Without them no numbers show. */
  lines?: SubtitleLine[];
  participants?: ParticipantInfo[];
  /** Language of this participant: goes first in the language bridge. */
  language?: string;
};

const step = (i: number) => ({ "--i": i }) as CSSProperties;

/** A number that counts up (CSS only). The real value sits in a screen-reader-only twin. */
function Count({ value, pad, i, suffix }: { value: number; pad?: boolean; i: number; suffix?: string }) {
  return (
    <>
      <span
        aria-hidden="true"
        className={`count ${pad ? "count-pad" : ""}`}
        style={{ ...step(i), "--to": value } as CSSProperties}
      />
      {suffix ? <span aria-hidden="true">{suffix}</span> : null}
    </>
  );
}

function Stat({
  label,
  readable,
  i,
  children,
}: {
  label: string;
  readable: string;
  i: number;
  children: React.ReactNode;
}) {
  return (
    <div className="recap-in flex flex-col gap-1 px-4 py-4 sm:px-6 sm:py-5" style={step(i)}>
      <dt className="text-sm text-fog-dim">{label}</dt>
      <dd className="font-display text-4xl font-semibold tabular-nums leading-none tracking-tight text-fog sm:text-5xl">
        <span className="sr-only">{readable}</span>
        {children}
      </dd>
    </div>
  );
}

/** The two (or three) languages as chips joined by a line with a spark travelling along it. */
function Bridge({ codes }: { codes: string[] }) {
  return (
    <div
      role="img"
      aria-label={`Languages: ${codes.map(languageLabel).join(", ")}`}
      className="flex items-start gap-3 px-4 py-5 sm:gap-5 sm:px-6 sm:py-6"
    >
      {codes.map((code, idx) => (
        <Fragment key={code}>
          {idx > 0 ? (
            <span className="relative mt-[1.1rem] h-px min-w-6 flex-1 sm:mt-[1.85rem] sm:min-w-16" aria-hidden="true">
              <span
                className="bridge-line absolute inset-0 block bg-gradient-to-r from-violet via-violet-soft to-amber"
                style={step(2 + idx)}
              />
              <span
                className="bridge-spark absolute -top-[3px] block size-2 rounded-full bg-fog shadow-[0_0_12px_3px_rgb(185_162_251/0.8)]"
                style={step(2 + idx)}
              />
            </span>
          ) : null}
          <span
            aria-hidden="true"
            className="recap-in flex flex-col items-center gap-1"
            style={step(2 + idx)}
          >
            <span className="font-display text-4xl font-semibold leading-none tracking-tight sm:text-6xl">
              {code.toUpperCase()}
            </span>
            <span className="text-sm text-fog-dim">{languageLabel(code)}</span>
          </span>
        </Fragment>
      ))}
    </div>
  );
}

function SummarySkeleton() {
  return (
    <div className="flex flex-col gap-4" role="status">
      <p className="flex items-center gap-2 text-xl text-fog sm:text-2xl">
        Writing the summary...
        <span aria-hidden="true" className="flex gap-1">
          <span className="dot-blink size-1.5 rounded-full bg-violet-soft" />
          <span className="dot-blink size-1.5 rounded-full bg-violet-soft" />
          <span className="dot-blink size-1.5 rounded-full bg-violet-soft" />
        </span>
      </p>
      <div aria-hidden="true" className="flex flex-col gap-3">
        <span className="skeleton h-4 w-full rounded-full" />
        <span className="skeleton h-4 w-11/12 rounded-full" />
        <span className="skeleton h-4 w-3/5 rounded-full" />
      </div>
      <div aria-hidden="true" className="mt-2 flex flex-col gap-3 border-t border-line pt-5">
        <span className="skeleton h-4 w-2/3 rounded-full" />
        <span className="skeleton h-4 w-1/2 rounded-full" />
      </div>
    </div>
  );
}

function Tick({ i }: { i: number }) {
  return (
    <span
      aria-hidden="true"
      className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border border-violet/70 bg-violet/15"
    >
      <svg viewBox="0 0 16 16" className="size-4 text-violet-soft" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path className="tick" style={step(i)} d="M3.5 8.5l3 3 6-7" />
      </svg>
    </span>
  );
}

function SummaryBody({ summary }: { summary: SummaryMessage }) {
  const label = summaryLabel(summary.backend);
  const sentences = splitSentences(summary.text);
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="summary-title" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 id="summary-title" className="text-2xl font-semibold tracking-tight">
            Summary
          </h2>
          <span className="rounded-full bg-ink-3 px-2.5 py-0.5 text-sm text-fog-dim">
            {languageLabel(summary.language)}
          </span>
          {label ? (
            <span className="rounded-full border border-amber/60 px-2.5 py-0.5 text-sm text-amber">
              {label}
            </span>
          ) : null}
        </div>
        <p className="border-l-2 border-violet pl-4 text-xl leading-relaxed text-fog [overflow-wrap:anywhere] sm:pl-5 sm:text-2xl sm:leading-relaxed">
          {sentences.map((sentence, idx) => (
            <span key={idx} className="recap-in" style={step(idx)}>
              {sentence}{" "}
            </span>
          ))}
        </p>
      </section>

      <section aria-labelledby="actions-title" className="flex flex-col gap-3">
        <h2 id="actions-title" className="text-2xl font-semibold tracking-tight">
          Action items
        </h2>
        {summary.action_items.length > 0 ? (
          <ul className="flex flex-col divide-y divide-line">
            {summary.action_items.map((item, idx) => {
              const i = sentences.length + 1 + idx;
              return (
                <li key={idx} className="recap-in flex gap-3 py-3.5 first:pt-1" style={step(i)}>
                  <Tick i={i} />
                  <span className="text-lg text-fog [overflow-wrap:anywhere] sm:text-xl">{item}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-lg text-fog-dim">No action items.</p>
        )}
      </section>
    </div>
  );
}

export function MeetingEndedPanel({
  summary,
  transcriptUrl,
  onLeave,
  roomId,
  lines,
  participants = [],
  language,
}: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const stats = useMemo(
    () => (lines ? computeMeetingStats(lines, participants, language) : null),
    [lines, participants, language],
  );

  // The controls disappear when the meeting ends: move focus to the title so keyboard
  // and screen reader users land on the recap instead of on nothing.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const time = stats ? durationParts(stats.durationSec) : null;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 py-8 sm:gap-10 sm:px-8 sm:py-14">
      <header className="recap-in flex flex-col gap-2" style={step(0)}>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-5xl font-semibold leading-[0.95] tracking-tight focus:outline-none sm:text-7xl"
        >
          Meeting ended
        </h1>
        {roomId ? <p className="text-lg text-fog-dim">Recap of room {roomId}</p> : null}
      </header>

      {stats && time ? (
        <section aria-label="The meeting in numbers" className="overflow-hidden rounded-2xl border border-line bg-ink-2/80 backdrop-blur">
          {stats.languages.length > 1 ? (
            <div className="border-b border-line">
              <Bridge codes={stats.languages} />
              <p className="sr-only">{formatLanguages(stats.languages)}</p>
            </div>
          ) : null}
          <dl className="grid grid-cols-2 divide-line max-sm:divide-y sm:grid-cols-4 sm:divide-x [&>div:nth-child(2n)]:max-sm:border-l [&>div:nth-child(2n)]:max-sm:border-line">
            <Stat
              label="Length"
              readable={stats.durationSec > 0 ? formatDuration(stats.durationSec) : "under a second"}
              i={3}
            >
              {stats.durationSec === 0 ? (
                <span aria-hidden="true">&lt;1s</span>
              ) : time.minutes > 0 ? (
                <>
                  <Count value={time.minutes} i={3} suffix="m " />
                  <Count value={time.seconds} pad i={3} suffix="s" />
                </>
              ) : (
                <Count value={time.seconds} i={3} suffix="s" />
              )}
            </Stat>
            <Stat label="Utterances" readable={String(stats.utterances)} i={4}>
              <Count value={stats.utterances} i={4} />
            </Stat>
            <Stat label="Words spoken" readable={String(stats.words)} i={5}>
              <Count value={stats.words} i={5} />
            </Stat>
            <Stat label="People" readable={String(stats.people)} i={6}>
              <Count value={stats.people} i={6} />
            </Stat>
          </dl>
        </section>
      ) : null}

      <div aria-live="polite" aria-busy={summary === null}>
        {summary ? <SummaryBody summary={summary} /> : <SummarySkeleton />}
      </div>

      <div className="recap-in flex flex-col gap-3 sm:flex-row sm:items-center" style={step(9)}>
        <a
          href={transcriptUrl}
          download
          className="flex min-h-14 items-center justify-center gap-3 rounded-2xl bg-violet-deep px-8 text-lg font-semibold text-white shadow-[0_8px_32px_-8px_rgb(139_92_246/0.7)] transition-colors hover:bg-violet sm:flex-1"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 3v10M6 9l4 4 4-4M4 16h12" />
          </svg>
          Download transcript
        </a>
        <button
          type="button"
          onClick={onLeave}
          className="min-h-14 rounded-2xl border border-line px-8 text-lg font-semibold text-fog transition-colors hover:border-fog/40 hover:bg-fog/5"
        >
          Leave
        </button>
      </div>
    </main>
  );
}
