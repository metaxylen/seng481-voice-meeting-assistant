"use client";

import { useEffect, useRef } from "react";
import { formatTime } from "@/lib/subtitles";
import type { SubtitleLine } from "@/lib/roomState";

// Other speakers get a stable colour from their name. Yours is always amber.
const SPEAKER_COLORS = [
  { text: "text-violet-soft", bg: "bg-violet-soft" },
  { text: "text-sky-300", bg: "bg-sky-300" },
  { text: "text-rose", bg: "bg-rose" },
  { text: "text-orange-300", bg: "bg-orange-300" },
] as const;

function colorFor(line: SubtitleLine) {
  if (line.own) return { text: "text-amber", bg: "bg-amber" };
  let hash = 0;
  for (const ch of line.speakerName) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return SPEAKER_COLORS[hash % SPEAKER_COLORS.length];
}

/** The newest line is full strength; older lines recede so the eye stays at the bottom. */
function emphasis(fromEnd: number): string {
  if (fromEnd === 0) return "opacity-100";
  if (fromEnd === 1) return "opacity-80";
  return "opacity-55";
}

export function SubtitleList({ lines }: { lines: SubtitleLine[] }) {
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
  }

  useEffect(() => {
    const el = scroller.current;
    // Only follow new lines while the reader is at the bottom; never yank them back.
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [lines.length]);

  return (
    <div
      ref={scroller}
      onScroll={onScroll}
      role="log"
      aria-live="polite"
      aria-label="Live subtitles"
      className="min-h-0 flex-1 scroll-smooth overflow-y-auto overscroll-contain"
    >
      <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-end gap-7 px-5 py-8 sm:px-8">
        {lines.length === 0 ? (
          <p className="max-w-sm text-xl text-fog-dim">
            Nobody has spoken yet. Hold the button below and say something.
          </p>
        ) : null}
        {lines.map((line, i) => {
          const color = colorFor(line);
          return (
            <article
              key={line.id}
              className={
                `line-in flex gap-4 transition-opacity duration-500 ${emphasis(lines.length - 1 - i)} ` +
                // Your own lines sit on a faint amber surface, so they read as "mine" at a glance.
                (line.own ? "-mx-3 rounded-2xl bg-amber/[0.07] px-3 py-3" : "")
              }
            >
              <span
                aria-hidden="true"
                className={`mt-2 w-1 shrink-0 self-stretch rounded-full ${color.bg}`}
              />
              <div className="min-w-0">
                <header className="flex flex-wrap items-baseline gap-x-3 text-base">
                  <span className={`font-bold ${color.text}`}>
                    {line.speakerName}
                    {line.own ? " (you)" : ""}
                  </span>
                  <time className="tabular-nums text-fog-dim">{formatTime(line.ts)}</time>
                </header>
                <p className="mt-1 text-2xl font-bold leading-snug [overflow-wrap:anywhere] sm:text-4xl sm:leading-tight">
                  {line.text}
                </p>
                {line.sourceText ? (
                  <p className="mt-2 text-base text-fog-dim [overflow-wrap:anywhere]">
                    <span className="mr-2 rounded border border-line px-1.5 py-0.5 text-xs font-medium">
                      {(line.sourceLanguage ?? "").toUpperCase()}
                    </span>
                    {line.sourceText}
                  </p>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
