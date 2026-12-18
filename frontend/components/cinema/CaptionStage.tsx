"use client";

import { Fragment, type CSSProperties } from "react";
import { DubbedBadge } from "@/components/DubbedBadge";
import { speakerTint, TINT_TEXT } from "@/components/SpeakerChip";
import { KIND_LABEL, KindIcon } from "@/components/Highlights";
import { TINT_VAR } from "@/components/cinema/tint";
import { captionScale, type CaptionSize } from "@/lib/captionSize";
import type { HighlightKind } from "@/lib/highlights";
import type { PartialCaption, SubtitleLine } from "@/lib/roomState";

/** Lines kept on the stage: the live one and the credits fading above it. */
const ON_STAGE = 6;
/** The reveal stays under about a second however long the sentence is. */
const MAX_REVEAL_WORDS = 24;

function Words({ text }: { text: string }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((word, i) => (
          <Fragment key={i}>
            <span
              className="word"
              style={{ "--w": Math.min(i, MAX_REVEAL_WORDS) } as CSSProperties}
            >
              {word}
            </span>
            {i < words.length - 1 ? " " : null}
          </Fragment>
        ))}
      </span>
    </>
  );
}

/**
 * The stage. The newest sentence is huge in the middle (the translation, with the original under
 * it in the speaker's colour); the ones before it step back, shrink and fade like end credits.
 * All lines are one column that grows from the bottom, so a new sentence pushes the others up
 * with a CSS transition, no script.
 */
export function CaptionStage({
  lines,
  partials = [],
  size,
  marks,
  showOriginal = true,
  dubbing,
  children,
}: {
  lines: SubtitleLine[];
  /** Words still being spoken: dim, in the speaker's own language, until the final caption lands. */
  partials?: PartialCaption[];
  size: CaptionSize;
  marks?: ReadonlyMap<string, HighlightKind>;
  /** Show the speaker's own words under the translation. */
  showOriginal?: boolean;
  /** The caption being read aloud now (T-45): its line id and the voice label for the badge. */
  dubbing?: { lineId: string; label: string | null } | null;
  /** The empty state, shown while nobody has spoken. */
  children?: React.ReactNode;
}) {
  const visible = lines.slice(-ON_STAGE);
  return (
    <div
      role="log"
      aria-live="polite"
      aria-relevant="additions"
      aria-label="Live captions"
      className="relative flex min-h-0 flex-1 flex-col items-center justify-end px-5 pb-[10.5rem] sm:px-10 sm:pb-[max(11rem,22dvh)]"
      style={{ "--cap": captionScale(size) } as CSSProperties}
    >
      {lines.length === 0 && partials.length === 0 ? (
        <div className="my-auto">{children}</div>
      ) : (
        <div className="cap-stack min-h-0">
          {visible.map((line, i) => {
            const age = visible.length - 1 - i;
            const tint = speakerTint(line.speakerName, line.own);
            const mark = marks?.get(line.id);
            const hasSource = Boolean(line.sourceText);
            return (
              <article
                key={line.id}
                data-age={age}
                data-len={line.text.length > 110 ? "xl" : line.text.length > 70 ? "l" : "m"}
                className="cap"
                style={{ "--tint": TINT_VAR[tint] } as CSSProperties}
              >
                <div className="cap-inner">
                  <p className="cap-meta">
                    <span className={TINT_TEXT[tint]}>{line.own ? "You" : line.speakerName}</span>
                    {hasSource && line.sourceLanguage && line.language ? (
                      <span className="lang-chip">
                        <span aria-hidden="true">
                          {line.sourceLanguage.toUpperCase()} {"→"} {line.language.toUpperCase()}
                        </span>
                        <span className="sr-only">
                          translated from {line.sourceLanguage} to {line.language}
                        </span>
                      </span>
                    ) : line.language ? (
                      <span className="lang-chip">{line.language.toUpperCase()}</span>
                    ) : null}
                    {mark && age === 0 ? (
                      <span className="flex items-center gap-1.5 rounded-full border border-amber/50 px-2 py-0.5 font-display text-[0.8125rem] font-semibold uppercase tracking-[0.12em] text-amber">
                        <KindIcon kind={mark} className="size-3.5" />
                        {KIND_LABEL[mark]}
                      </span>
                    ) : null}
                    {dubbing && dubbing.lineId === line.id ? <DubbedBadge label={dubbing.label} /> : null}
                  </p>
                  <p className="cap-text">
                    <Words text={line.text} />
                  </p>
                  {hasSource && showOriginal ? (
                    <div className="cap-orig-wrap">
                      <div>
                        <p className="cap-orig" lang={line.sourceLanguage}>
                          {line.sourceText}
                        </p>
                      </div>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {partials.map((p) => {
        const tint = speakerTint(p.name, p.own);
        return (
          <div
            key={p.participantId}
            data-testid="partial-caption"
            className="partial-cap"
            style={{ "--tint": TINT_VAR[tint] } as CSSProperties}
          >
            <p className="cap-meta">
              <span className={TINT_TEXT[tint]}>{p.own ? "You" : p.name}</span>
              <span className="lang-chip">{p.language.toUpperCase()}</span>
              <span className="partial-tag">speaking</span>
            </p>
            <p className="partial-text" lang={p.language}>
              {p.text}
            </p>
          </div>
        );
      })}
    </div>
  );
}
