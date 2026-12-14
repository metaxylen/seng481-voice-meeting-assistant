"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Wordmark } from "@/components/BrandMark";
import { HighlightGroups } from "@/components/Highlights";
import { SpeakerChip, speakerTint, TINT_BG, TINT_TEXT } from "@/components/SpeakerChip";
import { languageLabel } from "@/lib/languages";
import { collectHighlights } from "@/lib/highlights";
import type { ParticipantInfo, SummaryMessage } from "@/lib/protocol";
import {
  computeMeetingStats,
  countWords,
  durationParts,
  formatDuration,
  formatLanguages,
  formatRecapMarkdown,
  recapExportFilename,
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
    <div className="recap-in flex flex-col gap-2 px-5 py-4" style={step(i)}>
      <dt className="font-display text-sm font-semibold uppercase tracking-[0.14em] text-muted">{label}</dt>
      <dd className="font-display text-4xl font-semibold tabular-nums leading-none tracking-tight text-fg">
        <span className="sr-only">{readable}</span>
        {children}
      </dd>
    </div>
  );
}

/** The two (or three) languages as codes joined by a hairline that draws itself once. */
function Bridge({ codes }: { codes: string[] }) {
  return (
    <div
      role="img"
      aria-label={`Languages: ${codes.map(languageLabel).join(", ")}`}
      className="flex items-start gap-3 px-5 py-5"
    >
      {codes.map((code, idx) => (
        <Fragment key={code}>
          {idx > 0 ? (
            <span className="relative mt-[1.1rem] h-px min-w-6 flex-1" aria-hidden="true">
              <span className="bridge-line absolute inset-0 block bg-amber/70" style={step(2 + idx)} />
            </span>
          ) : null}
          <span
            aria-hidden="true"
            className="recap-in flex flex-col items-center gap-1"
            style={step(2 + idx)}
          >
            <span className="font-display text-4xl font-semibold leading-none tracking-tight">
              {code.toUpperCase()}
            </span>
            <span className="text-sm text-muted">{languageLabel(code)}</span>
          </span>
        </Fragment>
      ))}
    </div>
  );
}

function SummarySkeleton() {
  return (
    <div className="flex flex-col gap-4" role="status">
      <p className="flex items-center gap-2 border-b border-line pb-3 font-display text-sm font-semibold uppercase tracking-[0.16em] text-soft">
        Writing the summary...
        <span aria-hidden="true" className="flex gap-1">
          <span className="dot-blink size-1.5 rounded-full bg-amber" />
          <span className="dot-blink size-1.5 rounded-full bg-amber" />
          <span className="dot-blink size-1.5 rounded-full bg-amber" />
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

/** An open checkbox: action items are still to do. Drawn, not interactive. */
function Tick({ i }: { i: number }) {
  return (
    <span
      aria-hidden="true"
      className="recap-in mt-1 size-5 shrink-0 rounded-[5px] border-[1.5px] border-muted/70 bg-page"
      style={step(i)}
    />
  );
}

/** "Doruk: send the slides" -> owner "Doruk" and the task, when the item names someone first. */
function splitOwner(item: string): { owner: string | null; task: string } {
  const m = /^([^:]{1,40}):\s+([\s\S]+)$/.exec(item);
  return m ? { owner: m[1].trim(), task: m[2] } : { owner: null, task: item };
}

const sectionTitle = "font-display text-sm font-semibold uppercase tracking-[0.16em] text-muted";

function SummaryBody({ summary, selfName }: { summary: SummaryMessage; selfName?: string }) {
  const label = summaryLabel(summary.backend);
  const sentences = splitSentences(summary.text);
  return (
    <div className="flex flex-col gap-12">
      <section aria-labelledby="summary-title" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line pb-3">
          <h2 id="summary-title" className={sectionTitle}>
            Summary
          </h2>
          <span className="rounded-md border border-line px-2 py-0.5 text-sm text-soft">
            {languageLabel(summary.language)}
          </span>
          {label ? (
            <span className="rounded-md border border-amber/50 px-2 py-0.5 text-sm text-amber">
              {label}
            </span>
          ) : null}
        </div>
        {/* Read like a document: one column of about 65 characters, generous line height. */}
        <p className="max-w-[62ch] text-xl leading-[1.65] text-fg [overflow-wrap:anywhere] sm:text-[1.5rem] sm:leading-[1.6]">
          {sentences.map((sentence, idx) => (
            <span key={idx} className="recap-in" style={step(idx)}>
              {sentence}{" "}
            </span>
          ))}
        </p>
      </section>

      <section aria-labelledby="actions-title" className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between border-b border-line pb-3">
          <h2 id="actions-title" className={sectionTitle}>
            Action items
          </h2>
          {summary.action_items.length > 0 ? (
            <span aria-hidden="true" className="font-display text-sm font-semibold tabular-nums text-muted">
              {String(summary.action_items.length).padStart(2, "0")}
            </span>
          ) : null}
        </div>
        {summary.action_items.length > 0 ? (
          <ul className="flex flex-col divide-y divide-line">
            {summary.action_items.map((item, idx) => {
              const i = sentences.length + 1 + idx;
              const { owner, task } = splitOwner(item);
              const own = owner !== null && owner === selfName;
              return (
                <li
                  key={idx}
                  className="recap-in flex items-start gap-4 py-4"
                  style={step(i)}
                >
                  <Tick i={i} />
                  <span className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                    <span className="text-lg leading-snug text-fg [overflow-wrap:anywhere] sm:text-xl">
                      {owner ? <span className="sr-only">{owner}: </span> : null}
                      {task.charAt(0).toUpperCase() + task.slice(1)}
                    </span>
                    {owner ? (
                      <span
                        aria-hidden="true"
                        className="flex shrink-0 items-center gap-2 self-start rounded-full border border-line py-0.5 pl-0.5 pr-3 text-sm"
                      >
                        <SpeakerChip name={owner} own={own} size="sm" />
                        <span className={`font-bold ${TINT_TEXT[speakerTint(owner, own)]}`}>{owner}</span>
                      </span>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-3 text-lg text-muted">No action items.</p>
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
  const [copiedRecap, setCopiedRecap] = useState(false);
  const stats = useMemo(
    () => (lines ? computeMeetingStats(lines, participants, language) : null),
    [lines, participants, language],
  );

  // The controls disappear when the meeting ends: move focus to the title so keyboard
  // and screen reader users land on the recap instead of on nothing.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  // The live highlights again (T-34), from the same captions; apart from the backend summary.
  const highlights = useMemo(
    () => (lines ? collectHighlights(lines, participants.map((p) => p.name)) : []),
    [lines, participants],
  );

  const time = stats ? durationParts(stats.durationSec) : null;
  // Your own lines carry own: true; that name gets your amber chip in the action items.
  const selfName = lines?.find((l) => l.own)?.speakerName;
  const speakers = useMemo(() => {
    if (!lines || lines.length === 0) return [];
    const words = new Map<string, { words: number; own: boolean }>();
    for (const l of lines) {
      const entry = words.get(l.speakerName) ?? { words: 0, own: l.own };
      entry.words += countWords(l.sourceText ?? l.text);
      words.set(l.speakerName, entry);
    }
    const total = [...words.values()].reduce((sum, e) => sum + e.words, 0) || 1;
    return [...words.entries()]
      .map(([name, e]) => ({ name, own: e.own, words: e.words, share: e.words / total }))
      .sort((a, b) => b.words - a.words);
  }, [lines]);

  const recapMarkdown = useMemo(
    () => formatRecapMarkdown({ roomId, summary, lines, stats }),
    [roomId, summary, lines, stats],
  );

  async function copyRecap() {
    try {
      await navigator.clipboard.writeText(recapMarkdown);
      setCopiedRecap(true);
      window.setTimeout(() => setCopiedRecap(false), 1800);
    } catch {
      // Clipboard access can be denied in insecure contexts; fail quietly.
    }
  }

  function exportMarkdown() {
    const blob = new Blob([recapMarkdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = recapExportFilename(roomId);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5 sm:px-8">
          <Wordmark />
          <span className="flex items-center gap-2 rounded-full border border-line px-3 py-1 font-display text-sm font-semibold uppercase tracking-[0.14em] text-muted">
            <span aria-hidden="true" className="size-2 rounded-sm bg-muted" />
            Ended
          </span>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 content-start gap-8 px-5 pb-12 pt-10 sm:px-8 sm:pt-14 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr] lg:gap-x-16 lg:gap-y-6 lg:pb-16">
        <div className="flex min-w-0 flex-col gap-10 max-lg:contents lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <header className="recap-in flex flex-col gap-4 max-lg:order-1" style={step(0)}>
            <p className="flex items-center gap-2 font-display text-sm font-semibold uppercase tracking-[0.18em] text-amber">
              <span aria-hidden="true" className="h-px w-8 bg-amber" />
              Meeting recap
            </p>
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="text-[3.25rem] font-semibold leading-[0.92] tracking-[-0.02em] focus:outline-none sm:text-[4.5rem]"
            >
              Meeting ended
            </h1>
            {roomId || (stats && time) ? (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-lg text-muted">
                {roomId ? <span>Recap of room <span className="font-bold text-soft">{roomId}</span></span> : null}
                {stats && time ? (
                  <span className="contents max-sm:hidden">
                    <span aria-hidden="true" className="text-line">/</span>
                    <span className="tabular-nums">
                      {stats.durationSec > 0 ? formatDuration(stats.durationSec) : "under a second"}
                    </span>
                    <span aria-hidden="true" className="text-line">/</span>
                    <span className="tabular-nums">
                      {stats.people} {stats.people === 1 ? "person" : "people"}
                    </span>
                    {stats.languages.length > 1 ? (
                      <>
                        <span aria-hidden="true" className="text-line">/</span>
                        <span>{formatLanguages(stats.languages)}</span>
                      </>
                    ) : null}
                  </span>
                ) : null}
              </p>
            ) : null}
          </header>

          <div aria-live="polite" aria-busy={summary === null} className="max-lg:order-3">
            {summary ? <SummaryBody summary={summary} selfName={selfName} /> : <SummarySkeleton />}
          </div>

          {highlights.length > 0 ? (
            <div className="max-lg:order-3">
              <HighlightGroups highlights={highlights} selfName={selfName} style={step(8)} />
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-6 max-lg:order-4 lg:col-start-2 lg:row-start-2">
          {stats && time ? (
            <section aria-label="The meeting in numbers" className="overflow-hidden rounded-2xl border border-line bg-surface">
              {stats.languages.length > 1 ? (
                <div className="border-b border-line">
                  <Bridge codes={stats.languages} />
                  <p className="sr-only">{formatLanguages(stats.languages)}</p>
                </div>
              ) : null}
              <dl className="grid grid-cols-2 divide-line [&>div:nth-child(-n+2)]:border-b [&>div:nth-child(-n+2)]:border-line [&>div:nth-child(2n)]:border-l [&>div:nth-child(2n)]:border-line">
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

          {speakers.length > 0 ? (
            <section aria-labelledby="speakers-title" className="recap-in flex flex-col gap-4 rounded-2xl border border-line px-5 py-5" style={step(7)}>
              <h2 id="speakers-title" className={sectionTitle}>
                Who spoke
              </h2>
              <ul className="flex flex-col gap-4">
                {speakers.map((sp) => {
                  const tint = speakerTint(sp.name, sp.own);
                  return (
                    <li key={sp.name} className="flex flex-col gap-2">
                      <span className="flex items-center gap-2.5">
                        <SpeakerChip name={sp.name} own={sp.own} size="sm" />
                        <span className={`font-bold ${TINT_TEXT[tint]}`}>
                          {sp.name}
                          {sp.own ? " (you)" : ""}
                        </span>
                        <span className="ml-auto text-sm tabular-nums text-muted">
                          {sp.words} {sp.words === 1 ? "word" : "words"}
                        </span>
                      </span>
                      <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-raised">
                        <span
                          className={`bridge-line block h-full rounded-full ${TINT_BG[tint]}`}
                          style={{ ...step(8), width: `${Math.max(4, Math.round(sp.share * 100))}%` }}
                        />
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>

        <div
          className="recap-in flex flex-wrap gap-3 max-lg:order-2 lg:col-start-2 lg:row-start-1 lg:flex-col"
          style={step(9)}
        >
          <a
            href={transcriptUrl}
            download
            className="flex min-h-14 flex-1 items-center justify-center gap-2.5 rounded-xl bg-amber px-4 text-base font-bold sm:px-6 sm:text-lg text-page shadow-[inset_0_-3px_0_rgb(0_0_0/0.14)] transition-colors hover:bg-[#f5b752] lg:flex-none"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 3v10M6 9l4 4 4-4M4 16h12" />
            </svg>
            Download transcript
          </a>
          <div className="flex flex-1 gap-3 lg:flex-none">
            <button
              type="button"
              onClick={() => void copyRecap()}
              className="min-h-12 flex-1 rounded-xl border border-line bg-surface/70 px-4 text-sm font-bold text-fg transition-colors hover:border-amber/60 hover:bg-surface"
            >
              {copiedRecap ? "Copied recap" : "Copy recap"}
            </button>
            <button
              type="button"
              onClick={exportMarkdown}
              className="min-h-12 flex-1 rounded-xl border border-line bg-surface/70 px-4 text-sm font-bold text-fg transition-colors hover:border-amber/60 hover:bg-surface"
            >
              Export Markdown
            </button>
          </div>
          <button
            type="button"
            onClick={onLeave}
            className="min-h-14 rounded-xl border border-line px-5 text-base font-bold text-fg sm:px-6 sm:text-lg transition-colors hover:border-muted hover:bg-surface"
          >
            Leave
          </button>
        </div>
      </main>
    </div>
  );
}