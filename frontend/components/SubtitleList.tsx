"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SpeakerChip, speakerTint, TINT_TEXT } from "@/components/SpeakerChip";
import { DubbedBadge } from "@/components/DubbedBadge";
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
  dubbing,
}: {
  lines: SubtitleLine[];
  /** Lines the highlight rules picked out (T-34), by line id: they get a small kind tag. */
  marks?: ReadonlyMap<string, HighlightKind>;
  /** The caption being read aloud now (T-45): its line id and the voice label for the badge. */
  dubbing?: { lineId: string; label: string | null } | null;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const lastTop = useRef(0);
  const [query, setQuery] = useState("");
  const [viewMode, setViewMode] = useState<SubtitleViewMode>("both");
  const [searchOpen, setSearchOpen] = useState(false);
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
    <div className="relative flex min-h-0 flex-1 flex-col">
      {lines.length > 0 ? (
        <div
          role="region"
          aria-label="Subtitle controls"
          className="border-b border-line/70 bg-page/90 px-4 py-2 backdrop-blur-sm sm:px-8"
        >
          <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center gap-x-3 gap-y-2">
            <button
              type="button"
              aria-expanded={searchOpen || isFiltering}
              aria-label="Search captions"
              onClick={() => setSearchOpen((o) => !o)}
              className="flex size-11 items-center justify-center rounded-full border border-line bg-surface sm:hidden"
            >
              <SearchIcon />
            </button>
            <label
              className={
                "min-h-11 min-w-[11rem] flex-1 items-center gap-2 rounded-full border border-line bg-surface px-4 focus-within:border-amber max-sm:order-[11] max-sm:basis-full sm:flex " +
                (searchOpen || isFiltering ? "flex" : "hidden")
              }
            >
              <SearchIcon />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search captions or people"
                aria-label="Search subtitles"
                className="min-w-0 flex-1 bg-transparent text-base text-fg placeholder:text-muted focus:outline-none [&::-webkit-search-cancel-button]:hidden"
              />
              {isFiltering ? (
                <>
                  <span className="text-sm tabular-nums text-muted">
                    {visibleLines.length}/{lines.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="-mr-2 flex size-11 items-center justify-center rounded-full text-soft hover:text-fg"
                    aria-label="Clear search"
                  >
                    <span aria-hidden="true">&times;</span>
                  </button>
                </>
              ) : null}
            </label>
            <div
              role="group"
              aria-label="Subtitle language view"
              className="flex items-center rounded-full border border-line bg-surface p-1 max-sm:order-10 max-sm:w-full"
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
                      "min-h-11 rounded-full px-3 text-base font-bold transition-colors max-sm:flex-1 sm:px-4 " +
                      (active ? "bg-fg text-page" : "text-soft hover:text-fg")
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
              className="flex items-center rounded-full border border-line bg-surface p-1 max-sm:ml-auto"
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
                      "min-h-11 min-w-11 rounded-full px-2 text-base font-bold transition-colors " +
                      (active ? "bg-fg text-page" : "text-soft hover:text-fg")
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

      <div
        ref={scroller}
        onScroll={onScroll}
        role="log"
        aria-live="polite"
        aria-label="Live subtitles"
        // Older lines fade out under the controls, like a caption roll.
        className="caption-roll min-h-0 flex-1 scroll-smooth overflow-y-auto overscroll-contain"
      >
        <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col justify-end gap-5 px-4 pb-6 pt-14 sm:gap-7 sm:px-8 sm:pb-8">
          {lines.length === 0 ? (
            <div className="my-auto flex flex-col items-center gap-6 py-10 text-center">
              <div aria-hidden="true" className="flex w-full max-w-xs flex-col items-center gap-3">
                <span className="h-2.5 w-2/3 rounded-full bg-raised" />
                <span className="h-2.5 w-5/6 rounded-full bg-raised" />
                <span className="live-dot h-3.5 w-1/2 rounded-full bg-amber/70" />
              </div>
              <div className="flex flex-col items-center gap-3">
                <span className="flex items-center gap-2 font-display text-sm font-semibold uppercase tracking-[0.18em] text-amber">
                  <span aria-hidden="true" className="live-dot size-2 rounded-full bg-amber" />
                  Standing by
                </span>
                <p className="max-w-lg text-2xl font-bold leading-snug text-soft sm:text-[1.75rem]">
                  Nobody has spoken yet. Turn on your mic below and say something.
                </p>
                <p className="max-w-md text-base text-muted">
                  Your words appear here as you speak, and everyone reads them in their own language.
                </p>
              </div>
            </div>
          ) : null}

          {lines.length > 0 && visibleLines.length === 0 ? (
            <div className="my-auto flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface/60 p-6 text-center">
              <p className="text-base font-semibold text-soft">
                No captions match &ldquo;{query.trim()}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => setQuery("")}
                className="min-h-11 rounded-full border border-line px-5 text-base font-bold text-fg transition-colors hover:border-amber/60"
              >
                Reset search
              </button>
            </div>
          ) : null}

          {visibleLines.map((line, i) => {
            // The newest line is the live one: biggest, full-strength text, on a raised card.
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
            const mark = marks?.get(line.id);

            return (
              <article
                key={line.id}
                id={captionAnchorId(line.id)}
                // Focusable from script only: a highlight moves focus here after scrolling to it.
                tabIndex={-1}
                className={
                  "line-in group relative grid grid-cols-[2.25rem_1fr] gap-x-3 rounded-2xl sm:grid-cols-[2.5rem_1fr] sm:gap-x-4 " +
                  (newest
                    ? "border border-line bg-surface px-3 py-4 shadow-[inset_3px_0_0_var(--amber)] sm:px-5 sm:py-5"
                    : "px-3 py-1 sm:px-5")
                }
              >
                <SpeakerChip
                  name={line.speakerName}
                  own={line.own}
                  size="md"
                  className="row-span-3 mt-0.5 sm:size-10 sm:text-base"
                />
                <header className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-base">
                  <span className={`font-bold ${TINT_TEXT[tint]}`}>
                    {line.speakerName}
                    {line.own ? " (you)" : ""}
                  </span>
                  {line.sourceLanguage && line.language && line.sourceText ? (
                    <span className="rounded-full border border-line px-2 font-display text-sm font-semibold tracking-wide text-muted">
                      <span aria-hidden="true">
                        {line.sourceLanguage.toUpperCase()} {"\u2192"} {line.language.toUpperCase()}
                      </span>
                      <span className="sr-only">
                        translated from {line.sourceLanguage} to {line.language}
                      </span>
                    </span>
                  ) : null}
                  {mark ? (
                    <span
                      className={
                        "hl-in flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-display text-xs font-semibold uppercase tracking-[0.14em] transition-colors duration-500 " +
                        (newest ? "border-amber/50 text-amber" : "border-line text-soft")
                      }
                    >
                      <KindIcon kind={mark} className="size-3.5" />
                      {/* Phones: the icon alone keeps the speaker row on one line. */}
                      <span className="max-sm:sr-only">{KIND_LABEL[mark]}</span>
                    </span>
                  ) : null}
                  {dubbing && dubbing.lineId === line.id ? <DubbedBadge label={dubbing.label} /> : null}
                  <span className="ml-auto flex items-center gap-1">
                    {newest ? (
                      <span
                        aria-hidden="true"
                        className="mr-2 flex items-center gap-1.5 font-display max-sm:hidden text-xs font-semibold uppercase tracking-[0.16em] text-amber"
                      >
                        <span className="live-dot size-1.5 rounded-full bg-amber" />
                        Now
                      </span>
                    ) : null}
                    <time className="text-sm tabular-nums text-muted max-sm:hidden">{formatTime(line.ts)}</time>
                    <button
                      type="button"
                      onClick={() => void copyLine(line)}
                      aria-label={`Copy line from ${line.speakerName}`}
                      className="flex min-h-11 min-w-11 items-center justify-center rounded-full px-2 text-sm font-bold text-muted transition-colors hover:text-fg sm:opacity-0 sm:focus-visible:opacity-100 sm:group-hover:opacity-100"
                    >
                      {isCopied ? "Copied" : <CopyIcon />}
                    </button>
                  </span>
                </header>
                <p
                  className={
                    "col-start-2 mt-1 font-bold [overflow-wrap:anywhere] transition-[color,font-size] duration-500 " +
                    tone +
                    " " +
                    captionTextClass(captionSize, newest)
                  }
                >
                  {primaryText}
                </p>
                {showSecondary ? (
                  <p className="col-start-2 mt-2 flex items-baseline gap-2 text-base text-muted [overflow-wrap:anywhere] sm:text-lg">
                    <span className="shrink-0 rounded border border-line px-1.5 font-display text-sm font-semibold tracking-wide">
                      {(line.sourceLanguage ?? "").toUpperCase()}
                    </span>
                    <span className="italic">{line.sourceText}</span>
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function SearchIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="9" cy="9" r="5.5" />
      <path d="m13.5 13.5 3.5 3.5" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <rect x="7" y="7" width="9" height="9" rx="2" />
      <path d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
    </svg>
  );
}
