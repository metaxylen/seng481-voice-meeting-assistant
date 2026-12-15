"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SpeakerChip, speakerTint, TINT_BG, TINT_TEXT } from "@/components/SpeakerChip";
import { KIND_LABEL, KindIcon } from "@/components/Highlights";
import { captionAnchorId, type HighlightKind } from "@/lib/highlights";
import {
  filterSubtitleLines,
  formatSubtitleLineForCopy,
  formatTime,
  type SubtitleViewMode,
} from "@/lib/subtitles";
import type { SubtitleLine } from "@/lib/roomState";
import { CAPTION_SIZES, captionTextClass } from "@/lib/captionSize";
import { useCaptionSize } from "@/lib/useCaptionSize";

const VIEW_MODES: ReadonlyArray<{ id: SubtitleViewMode; label: string }> = [
  { id: "both", label: "All" },
  { id: "translated", label: "Translation" },
  { id: "original", label: "Original" },
];

export function SubtitleList({
  lines,
  marks,
}: {
  lines: SubtitleLine[];
  /** Lines the highlight rules picked out (T-34), by line id: they get a small kind tag. */
  marks?: ReadonlyMap<string, HighlightKind>;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const lastTop = useRef(0);
  const [query, setQuery] = useState("");
  const [viewMode, setViewMode] = useState<SubtitleViewMode>("both");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [captionSize, chooseCaptionSize] = useCaptionSize();

  const visibleLines = useMemo(() => filterSubtitleLines(lines, query), [lines, query]);
  const isFiltering = query.trim().length > 0;

  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    // Stop following only when the reader scrolls up. A smooth scroll to a new line passes
    // through "far from the bottom" too, and must not count as the reader leaving.
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 140) stickToBottom.current = true;
    else if (el.scrollTop < lastTop.current) stickToBottom.current = false;
    lastTop.current = el.scrollTop;
  }

  useEffect(() => {
    const el = scroller.current;
    // Only follow new lines while the reader is at the bottom and not actively filtering.
    if (el && stickToBottom.current && !isFiltering) el.scrollTop = el.scrollHeight;
  }, [lines.length, isFiltering]);

  async function copyLine(line: SubtitleLine) {
    try {
      await navigator.clipboard.writeText(formatSubtitleLineForCopy(line));
      setCopiedId(line.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === line.id ? null : prev));
      }, 1800);
    } catch {
      // Clipboard access can be denied in insecure contexts; fail quietly.
    }
  }

  return (
    <div
      ref={scroller}
      onScroll={onScroll}
      role="log"
      aria-live="polite"
      aria-label="Live subtitles"
      // Older lines fade out under the top bar, like a caption roll.
      className="caption-roll min-h-0 flex-1 scroll-smooth overflow-y-auto overscroll-contain"
    >
      <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col justify-end gap-6 px-4 pb-6 pt-16 sm:gap-8 sm:px-10 sm:pb-10">
        {lines.length > 0 ? (
          <div
            role="region"
            aria-label="Subtitle controls"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface/80 px-3 py-2 backdrop-blur-sm"
          >
            <div className="flex min-w-[12rem] flex-1 items-center gap-2">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search subtitles or speaker…"
                aria-label="Search subtitles"
                className="w-full bg-transparent text-sm text-fg placeholder:text-muted focus:outline-none"
              />
              {isFiltering ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="shrink-0 rounded-md border border-line px-2 py-0.5 text-xs font-medium text-soft transition-colors hover:border-amber/60 hover:text-fg"
                >
                  Clear
                </button>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isFiltering ? (
                <span className="text-xs tabular-nums text-muted">
                  {visibleLines.length}/{lines.length}
                </span>
              ) : null}
              <div
                role="group"
                aria-label="Subtitle language view"
                className="flex items-center rounded-lg border border-line bg-raised/70 p-0.5"
              >
                {VIEW_MODES.map((mode) => {
                  const active = viewMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setViewMode(mode.id)}
                      className={
                        "rounded-md px-2.5 py-1 text-xs font-semibold transition-colors " +
                        (active ? "bg-amber text-ink" : "text-soft hover:text-fg")
                      }
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
              <div
                role="group"
                aria-label="Caption size"
                className="flex items-center rounded-lg border border-line bg-raised/70 p-0.5"
              >
                {CAPTION_SIZES.map((size) => {
                  const active = captionSize === size.id;
                  return (
                    <button
                      key={size.id}
                      type="button"
                      aria-pressed={active}
                      aria-label={size.name}
                      title={size.name}
                      onClick={() => chooseCaptionSize(size.id)}
                      className={
                        "min-w-8 rounded-md px-2 py-1 text-xs font-semibold transition-colors " +
                        (active ? "bg-amber text-ink" : "text-soft hover:text-fg")
                      }
                    >
                      {size.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}

        {lines.length === 0 ? (
          <div className="my-auto flex flex-col items-start gap-6 py-10">
            {/* Three empty caption bars: where the words will appear. */}
            <div aria-hidden="true" className="flex w-full max-w-md flex-col gap-3">
              <span className="h-2.5 w-2/3 rounded-full bg-raised" />
              <span className="h-2.5 w-5/6 rounded-full bg-raised" />
              <span className="live-dot h-3.5 w-1/2 rounded-full bg-amber/70" />
            </div>
            <div className="flex flex-col gap-3">
              <span className="flex items-center gap-2 font-display text-sm font-semibold uppercase tracking-[0.18em] text-amber">
                <span aria-hidden="true" className="live-dot size-2 rounded-full bg-amber" />
                Standing by
              </span>
              <p className="max-w-lg text-2xl font-bold leading-snug text-soft sm:text-[1.75rem]">
                Nobody has spoken yet. Tap the microphone below and say something.
              </p>
            </div>
          </div>
        ) : null}

        {lines.length > 0 && visibleLines.length === 0 ? (
          <div className="my-auto flex flex-col items-start gap-3 rounded-xl border border-line bg-surface/60 p-6">
            <p className="text-base font-semibold text-soft">
              No subtitle lines match &ldquo;{query.trim()}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => setQuery("")}
              className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-fg transition-colors hover:border-amber/60"
            >
              Reset search
            </button>
          </div>
        ) : null}

        {visibleLines.map((line, i) => {
          // The newest line is the live one: biggest, full-strength text, solid speaker rule.
          // The two before it step down to the soft tier; anything older goes quiet.
          const age = visibleLines.length - 1 - i;
          const newest = age === 0 && !isFiltering;
          const tint = speakerTint(line.speakerName, line.own);
          const tone = newest ? "text-fg" : age <= 2 ? "text-soft" : "text-muted";
          const hasSource = Boolean(line.sourceText);
          const primaryText =
            viewMode === "original" && hasSource ? line.sourceText! : line.text;
          const showSecondary = viewMode === "both" && hasSource;
          const isCopied = copiedId === line.id;

          return (
            <article
              key={line.id}
              id={captionAnchorId(line.id)}
              // Focusable from script only: a highlight moves focus here after scrolling to it.
              tabIndex={-1}
              className={
                "line-in group relative grid grid-cols-[3px_1fr] gap-x-4 sm:gap-x-6 " +
                (line.own ? "rounded-r-xl bg-surface/70 py-3 pr-4 sm:py-4 sm:pr-6" : "")
              }
            >
              <span
                aria-hidden="true"
                className={`row-span-3 rounded-full transition-opacity duration-500 ${TINT_BG[tint]} ${newest ? "opacity-100" : "opacity-35"}`}
              />
              <header className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-base">
                <SpeakerChip name={line.speakerName} own={line.own} size="sm" />
                <span className={`font-bold ${TINT_TEXT[tint]}`}>
                  {line.speakerName}
                  {line.own ? " (you)" : ""}
                </span>
                {line.sourceLanguage && line.language && line.sourceText ? (
                  <span
                    aria-hidden="true"
                    className="font-display text-sm font-semibold tracking-wide text-muted"
                  >
                    {line.sourceLanguage.toUpperCase()} {"\u2192"} {line.language.toUpperCase()}
                  </span>
                ) : null}
                {marks?.has(line.id) ? (
                  <span
                    className={
                      "hl-in flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 font-display text-xs font-semibold uppercase tracking-[0.14em] transition-colors duration-500 " +
                      (newest ? "border-amber/50 text-amber" : "border-line text-soft")
                    }
                  >
                    <KindIcon kind={marks.get(line.id)!} className="size-3.5" />
                    {/* Phones: the icon alone keeps the speaker row on one line. */}
                    <span className="max-sm:sr-only">{KIND_LABEL[marks.get(line.id)!]}</span>
                  </span>
                ) : null}
                <span className="ml-auto flex items-center gap-3">
                  {newest ? (
                    <span
                      aria-hidden="true"
                      className="flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-[0.16em] text-amber"
                    >
                      <span className="live-dot size-1.5 rounded-full bg-amber" />
                      Now
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void copyLine(line)}
                    aria-label={`Copy line from ${line.speakerName}`}
                    className="rounded-md border border-transparent px-2 py-0.5 text-xs font-medium text-muted opacity-80 transition-all hover:border-line hover:text-fg focus:opacity-100 group-hover:opacity-100"
                  >
                    {isCopied ? "Copied" : "Copy"}
                  </button>
                  <time className="text-sm tabular-nums text-muted">{formatTime(line.ts)}</time>
                </span>
              </header>
              <p
                className={
                  "col-start-2 mt-2 font-bold [overflow-wrap:anywhere] transition-[color,font-size] duration-500 " +
                  tone +
                  " " +
                  captionTextClass(captionSize, newest)
                }
              >
                {primaryText}
              </p>
              {showSecondary ? (
                <p className="col-start-2 mt-2 flex items-baseline gap-2 text-base text-muted [overflow-wrap:anywhere]">
                  <span className="shrink-0 rounded border border-line px-1.5 font-display text-sm font-semibold tracking-wide">
                    {(line.sourceLanguage ?? "").toUpperCase()}
                  </span>
                  <span>{line.sourceText}</span>
                </p>
              ) : null}
            </article>
          );
        })}
      </div>
    </div>
  );
}