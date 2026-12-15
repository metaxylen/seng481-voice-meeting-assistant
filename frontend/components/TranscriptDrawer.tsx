"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { HighlightList, KIND_LABEL, KindIcon, KindTally } from "@/components/Highlights";
import { CloseIcon, CopyIcon, DownloadIcon, SearchIcon } from "@/components/icons";
import { SpeakerChip, speakerTint, TINT_TEXT } from "@/components/SpeakerChip";
import { captionAnchorId, type Highlight, type HighlightKind } from "@/lib/highlights";
import type { SubtitleLine } from "@/lib/roomState";
import {
  filterSubtitleLines,
  formatSubtitleLineForCopy,
  formatTime,
  type SubtitleViewMode,
} from "@/lib/subtitles";

export type DrawerTab = "transcript" | "highlights";

const VIEW_MODES: ReadonlyArray<{ id: SubtitleViewMode; label: string }> = [
  { id: "both", label: "All" },
  { id: "translated", label: "Translation" },
  { id: "original", label: "Original" },
];

/**
 * The full record of the meeting, on demand: a panel on the right of the stage (laptop), a bottom
 * sheet (phone). Two tabs: the transcript with search and the All / Translation / Original filter,
 * and the highlights picked out of it. Download sits in the header.
 */
export function TranscriptDrawer({
  lines,
  marks,
  highlights,
  selfName,
  transcriptUrl,
  tab,
  onTab,
  onClose,
  onSelectHighlight,
}: {
  lines: SubtitleLine[];
  marks: ReadonlyMap<string, HighlightKind>;
  highlights: Highlight[];
  selfName?: string;
  transcriptUrl: string;
  tab: DrawerTab;
  onTab: (tab: DrawerTab) => void;
  onClose: () => void;
  onSelectHighlight: (lineId: string) => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const tabs: ReadonlyArray<{ id: DrawerTab; label: string; count: number }> = [
    { id: "transcript", label: "Transcript", count: lines.length },
    { id: "highlights", label: "Highlights", count: highlights.length },
  ];

  return (
    <>
      <div aria-hidden="true" onClick={onClose} className="sheet-backdrop fixed inset-0 z-40 bg-black/60 lg:hidden" />
      <aside
        role="dialog"
        aria-label="Meeting transcript"
        className={
          "drawer z-50 flex flex-col overflow-hidden border border-line bg-surface shadow-2xl " +
          "max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:h-[84dvh] max-lg:rounded-t-[1.75rem] " +
          "lg:my-3 lg:mr-3 lg:w-[26rem] lg:shrink-0 lg:rounded-3xl xl:w-[28rem]"
        }
      >
        <div aria-hidden="true" className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-line lg:hidden" />
        <header className="flex shrink-0 items-center gap-1.5 px-3 pb-2 pt-1.5 lg:pt-3">
          <div role="tablist" aria-label="Transcript views" className="flex flex-1 gap-1 rounded-full bg-page p-1">
            {tabs.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  id={`drawer-tab-${t.id}`}
                  aria-selected={active}
                  aria-controls="drawer-panel"
                  onClick={() => onTab(t.id)}
                  className={
                    "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-3 text-base font-bold transition-colors " +
                    (active ? "bg-raised text-fg" : "text-muted hover:text-fg")
                  }
                >
                  {t.label}
                  <span className={"text-sm tabular-nums " + (active ? "text-amber" : "text-muted")}>{t.count}</span>
                </button>
              );
            })}
          </div>
          <a
            href={transcriptUrl}
            download
            aria-label="Download transcript"
            title="Download transcript"
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-soft transition-colors hover:bg-raised hover:text-fg"
          >
            <DownloadIcon className="size-5" />
          </a>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close transcript"
            title="Close"
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-soft transition-colors hover:bg-raised hover:text-fg"
          >
            <CloseIcon className="size-5" />
          </button>
        </header>

        <div id="drawer-panel" role="tabpanel" aria-labelledby={`drawer-tab-${tab}`} className="flex min-h-0 flex-1 flex-col">
          {tab === "transcript" ? (
            <TranscriptPanel lines={lines} marks={marks} />
          ) : (
            <HighlightsPanel highlights={highlights} selfName={selfName} onSelect={onSelectHighlight} />
          )}
        </div>
      </aside>
    </>
  );
}

function TranscriptPanel({
  lines,
  marks,
}: {
  lines: SubtitleLine[];
  marks: ReadonlyMap<string, HighlightKind>;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const lastTop = useRef(0);
  const [query, setQuery] = useState("");
  const [viewMode, setViewMode] = useState<SubtitleViewMode>("both");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const visible = useMemo(() => filterSubtitleLines(lines, query), [lines, query]);
  const isFiltering = query.trim().length > 0;

  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    // Stop following only when the reader scrolls up; a smooth scroll to a new line passes
    // through "far from the bottom" too, and must not count as the reader leaving.
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 140) stickToBottom.current = true;
    else if (el.scrollTop < lastTop.current) stickToBottom.current = false;
    lastTop.current = el.scrollTop;
  }

  useEffect(() => {
    const el = scroller.current;
    if (el && stickToBottom.current && !isFiltering) el.scrollTop = el.scrollHeight;
  }, [lines.length, isFiltering]);

  async function copyLine(line: SubtitleLine) {
    try {
      await navigator.clipboard.writeText(formatSubtitleLineForCopy(line));
      setCopiedId(line.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === line.id ? null : prev)), 1800);
    } catch {
      // Clipboard access can be denied in insecure contexts; fail quietly.
    }
  }

  return (
    <>
      <div className="flex shrink-0 flex-col gap-2 border-b border-line px-3 pb-3">
        <label className="flex min-h-11 items-center gap-2 rounded-full bg-page px-4 focus-within:ring-2 focus-within:ring-amber">
          <SearchIcon className="size-5 text-muted" />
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
        <div role="group" aria-label="Subtitle language view" className="flex rounded-full bg-page p-1">
          {VIEW_MODES.map((mode) => {
            const active = viewMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                aria-pressed={active}
                onClick={() => setViewMode(mode.id)}
                className={
                  "min-h-10 flex-1 rounded-full px-3 text-base font-bold transition-colors " +
                  (active ? "bg-fg text-page" : "text-soft hover:text-fg")
                }
              >
                {mode.label}
              </button>
            );
          })}
        </div>
      </div>

      <div ref={scroller} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2">
        {lines.length === 0 ? (
          <p className="px-3 py-8 text-center text-base text-muted">
            The transcript fills in as people speak.
          </p>
        ) : null}
        {lines.length > 0 && visible.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-3 py-8 text-center">
            <p className="text-base font-semibold text-soft">No captions match &ldquo;{query.trim()}&rdquo;.</p>
            <button
              type="button"
              onClick={() => setQuery("")}
              className="min-h-11 rounded-full border border-line px-5 text-base font-bold text-fg transition-colors hover:border-amber/60"
            >
              Reset search
            </button>
          </div>
        ) : null}
        <ol className="flex flex-col">
          {visible.map((line) => {
            const tint = speakerTint(line.speakerName, line.own);
            const hasSource = Boolean(line.sourceText);
            const primary = viewMode === "original" && hasSource ? line.sourceText! : line.text;
            const showSecondary = viewMode === "both" && hasSource;
            const mark = marks.get(line.id);
            return (
              <li
                key={line.id}
                id={captionAnchorId(line.id)}
                // Focusable from script only: a highlight moves focus here after scrolling to it.
                tabIndex={-1}
                className="group grid grid-cols-[2rem_1fr] gap-x-3 rounded-xl px-2 py-2.5"
              >
                <SpeakerChip name={line.speakerName} own={line.own} className="mt-0.5" />
                <div className="min-w-0">
                  <div className="flex items-center gap-x-2 text-sm">
                    <span className={`truncate font-bold ${TINT_TEXT[tint]}`}>
                      {line.speakerName}
                      {line.own ? " (you)" : ""}
                    </span>
                    <time className="shrink-0 tabular-nums text-muted">{formatTime(line.ts)}</time>
                    {mark ? (
                      <span className="flex shrink-0 items-center gap-1 rounded-full bg-amber/15 px-2 py-0.5 text-xs font-bold text-amber">
                        <KindIcon kind={mark} className="size-3" />
                        {KIND_LABEL[mark]}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void copyLine(line)}
                      aria-label={`Copy line from ${line.speakerName}`}
                      className="ml-auto flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-1.5 text-sm font-bold text-muted transition-colors hover:text-fg lg:opacity-0 lg:focus-visible:opacity-100 lg:group-hover:opacity-100"
                    >
                      {copiedId === line.id ? "Copied" : <CopyIcon className="size-4" />}
                    </button>
                  </div>
                  <p className="mt-0.5 text-base leading-snug text-fg [overflow-wrap:anywhere]">{primary}</p>
                  {showSecondary ? (
                    <p className="mt-1 flex items-baseline gap-1.5 text-sm leading-snug text-muted [overflow-wrap:anywhere]">
                      <span className="shrink-0 rounded border border-line px-1 font-display text-xs font-semibold">
                        {(line.sourceLanguage ?? "").toUpperCase()}
                      </span>
                      <span lang={line.sourceLanguage}>{line.sourceText}</span>
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </>
  );
}

function HighlightsPanel({
  highlights,
  selfName,
  onSelect,
}: {
  highlights: Highlight[];
  selfName?: string;
  onSelect: (lineId: string) => void;
}) {
  const newest = highlights.at(-1)?.id ?? null;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-3 pb-4 pt-2">
      <p className="px-1 text-sm leading-snug text-muted">
        Decisions, actions, questions and dates, picked out as people say them. They can miss a point.
      </p>
      <KindTally highlights={highlights} />
      {highlights.length > 0 ? (
        <HighlightList highlights={highlights} onSelect={onSelect} selfName={selfName} newestId={newest} />
      ) : (
        <p className="rounded-xl border border-dashed border-line px-4 py-5 text-base leading-snug text-muted">
          Nothing yet. Say &ldquo;let&rsquo;s book the room for Thursday&rdquo; and it shows up here.
        </p>
      )}
    </div>
  );
}
