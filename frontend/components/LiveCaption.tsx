"use client";

import { useEffect, useState } from "react";
import { KindIcon, KIND_LABEL } from "@/components/Highlights";
import { speakerTint, TINT_BG, TINT_TEXT } from "@/components/SpeakerChip";
import { stageCaptionClasses, type CaptionSize } from "@/lib/captionSize";
import type { HighlightKind } from "@/lib/highlights";
import type { SubtitleLine } from "@/lib/roomState";

/** Film subtitles leave the screen when nobody speaks; the transcript keeps everything. */
const QUIET_AFTER_MS = 14_000;

/**
 * The lower third: the line being said now, large, in a dark glass box with who said it; the
 * original under it, small; the line before it above, fading out. Like film subtitles on a picture.
 */
export function LiveCaption({
  lines,
  marks,
  size,
  showOriginal,
  empty,
}: {
  lines: ReadonlyArray<SubtitleLine>;
  marks: ReadonlyMap<string, HighlightKind>;
  size: CaptionSize;
  showOriginal: boolean;
  /** What to say before the first line, usually how to start. */
  empty: React.ReactNode;
}) {
  const current = lines.at(-1);
  const previous = lines.length > 1 ? lines[lines.length - 2] : undefined;
  const [quietFor, setQuietFor] = useState<string | null>(null);
  const currentId = current?.id;

  useEffect(() => {
    if (!currentId) return;
    const id = setTimeout(() => setQuietFor(currentId), QUIET_AFTER_MS);
    return () => clearTimeout(id);
  }, [currentId]);

  const quiet = current !== undefined && quietFor === current.id;
  const cls = stageCaptionClasses(size);

  return (
    <div
      className="caption-zone mx-auto flex min-h-[13rem] w-full max-w-[58rem] flex-col justify-end gap-2.5 px-3 sm:min-h-[15.5rem] sm:px-6"
      data-quiet={quiet}
    >
      <div role="log" aria-live="polite" aria-label="Live captions" className="flex flex-col gap-2.5">
        {previous ? (
          <p
            key={previous.id}
            className={`caption-prev caption-prev-in truncate px-5 text-soft opacity-55 ${cls.previous}`}
          >
            <span className={`font-bold ${TINT_TEXT[speakerTint(previous.speakerName, previous.own)]}`}>
              {previous.speakerName}
            </span>
            <span className="text-muted">{"  "}</span>
            {previous.text}
          </p>
        ) : null}

        {current ? (
          <CaptionBox
            key={current.id}
            line={current}
            mark={marks.get(current.id)}
            lineClass={cls.line}
            originalClass={cls.original}
            showOriginal={showOriginal}
          />
        ) : null}
      </div>
      {!current ? empty : null}
    </div>
  );
}

function CaptionBox({
  line,
  mark,
  lineClass,
  originalClass,
  showOriginal,
}: {
  line: SubtitleLine;
  mark?: HighlightKind;
  lineClass: string;
  originalClass: string;
  showOriginal: boolean;
}) {
  const tint = speakerTint(line.speakerName, line.own);
  const translated = Boolean(line.sourceText && line.sourceLanguage && line.language);
  return (
    <figure className="caption-box line-in max-h-[44dvh] overflow-y-auto rounded-[1.375rem] px-5 py-4 sm:px-7 sm:py-5">
      <figcaption className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-base">
        <span aria-hidden="true" className={`size-2.5 rounded-full ${TINT_BG[tint]}`} />
        <span className={`font-bold ${TINT_TEXT[tint]}`}>
          {line.speakerName}
          {line.own ? " (you)" : ""}
        </span>
        {translated ? (
          <span className="rounded-full border border-white/15 px-2 font-display text-sm font-semibold tracking-wide text-soft">
            <span aria-hidden="true">
              {line.sourceLanguage!.toUpperCase()} {"→"} {line.language!.toUpperCase()}
            </span>
            <span className="sr-only">
              translated from {line.sourceLanguage} to {line.language}
            </span>
          </span>
        ) : null}
        {mark ? (
          <span className="hl-in flex items-center gap-1.5 rounded-full bg-amber/15 px-2.5 py-0.5 text-sm font-bold text-amber">
            <KindIcon kind={mark} className="size-3.5" />
            {KIND_LABEL[mark]}
          </span>
        ) : null}
      </figcaption>
      <p className={`font-bold text-fg [overflow-wrap:anywhere] ${lineClass}`}>{line.text}</p>
      {showOriginal && translated ? (
        <p className={`mt-2.5 flex items-baseline gap-2 text-muted [overflow-wrap:anywhere] ${originalClass}`}>
          <span className="shrink-0 rounded border border-white/15 px-1.5 font-display text-sm font-semibold tracking-wide">
            {line.sourceLanguage!.toUpperCase()}
          </span>
          <span lang={line.sourceLanguage}>{line.sourceText}</span>
        </p>
      ) : null}
    </figure>
  );
}
