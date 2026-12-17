"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DubbedBadge } from "@/components/DubbedBadge";
import { HighlightList, KIND_LABEL, KindIcon, KindTally } from "@/components/Highlights";
import { initials, speakerTint, TINT_TEXT } from "@/components/SpeakerChip";
import { CloseIcon, CopyIcon, DownloadIcon, SearchIcon } from "@/components/cinema/icons";
import { TINT_VAR } from "@/components/cinema/tint";
import { captionAnchorId, type Highlight, type HighlightKind } from "@/lib/highlights";
import type { SubtitleLine } from "@/lib/roomState";
import {
  filterSubtitleLines,
  formatSubtitleLineForCopy,
  formatTime,
  type SubtitleViewMode,
} from "@/lib/subtitles";

const VIEW_MODES: ReadonlyArray<{ id: SubtitleViewMode; label: string }> = [
  { id: "both", label: "All" },
  { id: "translated", label: "Translation" },
  { id: "original", label: "Original" },
];

const FLASH_MS = 1800;

/** Scrolls the transcript to one line and washes it amber for a moment (a highlight was clicked). */
function showCaption(lineId: string) {
  const el = document.getElementById(captionAnchorId(lineId));
  if (!el) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
  el.focus({ preventScroll: true });
  el.classList.remove("caption-flash");
  void el.offsetWidth; // restart the animation when the same line is picked twice
  el.classList.add("caption-flash");
  window.setTimeout(() => el.classList.remove("caption-flash"), FLASH_MS);
}

type Tab = "transcript" | "highlights";

/**
 * The full transcript on demand: search, All / Translation / Original, per-line copy, the
 * auto-detected highlights and the download. A side panel on wide screens, a sheet on phones.
 */
export function TranscriptDrawer({
  lines,
  marks,
  dubbing,
  highlights,
  selfName,
  transcriptUrl,
  onClose,
}: {
  lines: SubtitleLine[];
  marks: ReadonlyMap<string, HighlightKind>;
  /** The caption being read aloud now (T-45). */
  dubbing?: { lineId: string; label: string | null } | null;
  highlights: Highlight[];
  selfName?: string;
  transcriptUrl: string;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>("transcript");
  const [query, setQuery] = useState("");
  const [viewMode, setViewMode] = useState<SubtitleViewMode>("both");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const stick = useRef(true);
  const visible = useMemo(() => filterSubtitleLines(lines, query), [lines, query]);
  const filtering = query.trim().length > 0;

  // The latest onClose, so a room re-render (a new caption) does not re-run the focus effect
  // below and pull focus out of the search box while someone types.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  // Focus moves in on open and back to where it was on close; Escape closes.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") closeRef.current();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, []);

  // Follow new lines while the reader is at the bottom and not searching.
  useEffect(() => {
    const el = scroller.current;
    if (el && tab === "transcript" && stick.current && !filtering) el.scrollTop = el.scrollHeight;
  }, [lines.length, tab, filtering]);

  function onScroll() {
    const el = scroller.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  }

  function pickHighlight(lineId: string) {
    setQuery("");
    setViewMode("both");
    setTab("transcript");
    stick.current = false;
    // The list is rendered again first; look for the line after two frames.
    requestAnimationFrame(() => requestAnimationFrame(() => showCaption(lineId)));
  }

  async function copyLine(line: SubtitleLine) {
    try {
      await navigator.clipboard.writeText(formatSubtitleLineForCopy(line));
      setCopiedId(line.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === line.id ? null : prev)), 1800);
    } catch {
      // Clipboard blocked in restricted contexts: fail quietly.
    }
  }

  const tabClass = (active: boolean) =>
    "min-h-11 flex-1 rounded-full px-4 text-base font-bold transition-colors " +
    (active ? "bg-fg text-page" : "text-soft hover:text-fg");

  return (
    <div className="fixed inset-0 z-40 flex justify-end lg:static lg:inset-auto lg:z-auto lg:h-full lg:w-[28rem] lg:flex-none xl:w-[30rem]">
      <div aria-hidden="true" onClick={onClose} className="backdrop-in absolute inset-0 bg-black/55 sm:bg-black/40 lg:hidden" />
      <aside
        role="dialog"
        aria-label="Transcript"
        className="panel-right glass relative flex h-full w-full flex-col bg-[#131417]/92 sm:max-w-[26rem] sm:border-y-0 sm:border-r-0 lg:max-w-none max-sm:mt-12 max-sm:h-[calc(100%-3rem)] max-sm:rounded-t-3xl"
      >
        <header className="flex items-center gap-3 px-5 pb-3 pt-4">
          <h2 className="text-xl font-bold tracking-tight text-fg">Transcript</h2>
          <span className="rounded-full bg-white/8 px-2.5 py-0.5 text-sm font-bold tabular-nums text-soft">
            {lines.length}
          </span>
          <a
            href={transcriptUrl}
            download
            className="ml-auto flex min-h-11 items-center gap-2 rounded-full border border-white/15 px-4 text-base font-bold text-soft transition-colors hover:border-white/35 hover:text-fg"
          >
            <DownloadIcon />
            Download
          </a>
          <button
            ref={closeButton}
            type="button"
            onClick={onClose}
            aria-label="Close transcript"
            className="flex size-11 items-center justify-center rounded-full text-soft transition-colors hover:bg-white/10 hover:text-fg"
          >
            <CloseIcon />
          </button>
        </header>

        <div className="flex flex-col gap-3 px-5 pb-3">
          <div role="tablist" aria-label="Transcript views" className="flex rounded-full bg-white/6 p-1">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "transcript"}
              onClick={() => setTab("transcript")}
              className={tabClass(tab === "transcript")}
            >
              Captions
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "highlights"}
              onClick={() => setTab("highlights")}
              className={tabClass(tab === "highlights")}
            >
              Highlights{highlights.length > 0 ? ` · ${highlights.length}` : ""}
            </button>
          </div>

          {tab === "transcript" ? (
            <>
              <label className="flex min-h-11 items-center gap-2 rounded-full bg-white/6 px-4 focus-within:ring-2 focus-within:ring-amber">
                <SearchIcon className="size-5 shrink-0 text-muted" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search captions or people"
                  aria-label="Search subtitles"
                  className="min-w-0 flex-1 bg-transparent text-base text-fg placeholder:text-muted focus:outline-none [&::-webkit-search-cancel-button]:hidden"
                />
                {filtering ? (
                  <>
                    <span className="text-sm tabular-nums text-muted">
                      {visible.length}/{lines.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      aria-label="Clear search"
                      className="-mr-2 flex size-11 items-center justify-center rounded-full text-soft hover:text-fg"
                    >
                      <CloseIcon className="size-4" />
                    </button>
                  </>
                ) : null}
              </label>
              <div role="group" aria-label="Subtitle language view" className="flex rounded-full bg-white/6 p-1">
                {VIEW_MODES.map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={viewMode === mode.id}
                    onClick={() => setViewMode(mode.id)}
                    className={tabClass(viewMode === mode.id)}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </div>

        <div
          ref={scroller}
          onScroll={onScroll}
          className="stage-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          {tab === "highlights" ? (
            <div className="flex flex-col gap-3 px-2 pb-4">
              <KindTally highlights={highlights} />
              {highlights.length > 0 ? (
                <HighlightList
                  highlights={highlights}
                  onSelect={pickHighlight}
                  selfName={selfName}
                  newestId={highlights.at(-1)?.id ?? null}
                />
              ) : (
                <p className="rounded-xl border border-dashed border-white/15 px-4 py-4 text-base leading-relaxed text-muted">
                  Decisions, action items, questions and dates (auto-detected) appear here as people say them.
                </p>
              )}
            </div>
          ) : lines.length === 0 ? (
            <p className="px-3 py-8 text-center text-base text-muted">Nothing said yet.</p>
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-center gap-3 px-3 py-8 text-center">
              <p className="text-base font-semibold text-soft">No captions match &ldquo;{query.trim()}&rdquo;.</p>
              <button
                type="button"
                onClick={() => setQuery("")}
                className="min-h-11 rounded-full border border-white/15 px-5 text-base font-bold text-fg hover:border-white/35"
              >
                Reset search
              </button>
            </div>
          ) : (
            <ul role="log" aria-label="Transcript" className="flex flex-col">
              {visible.map((line) => {
                const tint = speakerTint(line.speakerName, line.own);
                const hasSource = Boolean(line.sourceText);
                const primary = viewMode === "original" && hasSource ? line.sourceText! : line.text;
                const showOriginal = viewMode === "both" && hasSource;
                const mark = marks.get(line.id);
                return (
                  <li
                    key={line.id}
                    id={captionAnchorId(line.id)}
                    tabIndex={-1}
                    className="group grid grid-cols-[2.25rem_1fr] gap-x-3 rounded-2xl px-2 py-3 hover:bg-white/[0.04]"
                    style={{ "--tint": TINT_VAR[tint] } as React.CSSProperties}
                  >
                    <span
                      aria-hidden="true"
                      className="row-span-3 mt-0.5 flex size-9 items-center justify-center rounded-full font-display text-sm font-semibold"
                      style={{
                        color: "var(--tint)",
                        background: "color-mix(in srgb, var(--tint) 16%, #15161a)",
                      }}
                    >
                      {initials(line.speakerName) || "?"}
                    </span>
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-[0.9375rem]">
                      <span className={`truncate font-bold ${TINT_TEXT[tint]}`}>
                        {line.own ? "You" : line.speakerName}
                      </span>
                      <time className="shrink-0 tabular-nums text-muted">{formatTime(line.ts)}</time>
                      {mark ? (
                        <span className="flex shrink-0 items-center gap-1 rounded-full border border-white/15 px-2 py-px font-display text-[0.8125rem] font-semibold uppercase tracking-[0.1em] text-soft">
                          <KindIcon kind={mark} className="size-3.5" />
                          {KIND_LABEL[mark]}
                        </span>
                      ) : null}
                      {/* No voice label here: the row is narrow, and the stage already names the voice. */}
                      {dubbing && dubbing.lineId === line.id ? <DubbedBadge label={null} /> : null}
                      <button
                        type="button"
                        onClick={() => void copyLine(line)}
                        aria-label={`Copy line from ${line.speakerName}`}
                        className="ml-auto flex min-h-11 min-w-11 items-center justify-center rounded-full px-2 text-sm font-bold text-muted transition-colors hover:text-fg sm:opacity-0 sm:focus-visible:opacity-100 sm:group-hover:opacity-100"
                      >
                        {copiedId === line.id ? "Copied" : <CopyIcon />}
                      </button>
                    </div>
                    <p className="col-start-2 text-lg font-bold leading-snug text-fg [overflow-wrap:anywhere]">
                      {primary}
                    </p>
                    {showOriginal ? (
                      <p className="col-start-2 mt-1 flex items-baseline gap-2 text-base leading-snug text-muted [overflow-wrap:anywhere]">
                        <span className="shrink-0 rounded border border-white/15 px-1.5 font-display text-[0.8125rem] font-semibold tracking-wide">
                          {(line.sourceLanguage ?? "").toUpperCase()}
                        </span>
                        <span style={{ color: "color-mix(in srgb, var(--tint) 80%, white)" }}>{line.sourceText}</span>
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
