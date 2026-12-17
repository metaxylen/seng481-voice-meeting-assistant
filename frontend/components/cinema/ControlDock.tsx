"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AssistantIcon, CloseIcon, EndIcon, OriginalIcon, TextSizeIcon, TranscriptIcon } from "@/components/cinema/icons";
import { CAPTION_SIZES, type CaptionSize } from "@/lib/captionSize";

/** The small floating cluster at the bottom: caption size, transcript, mic, AI notes, original words, end. */
export function ControlDock({
  mic,
  captionSize,
  onCaptionSize,
  transcriptOpen,
  onTranscript,
  linesCount,
  assistantOpen,
  onAssistant,
  assistantFresh,
  showOriginal,
  onShowOriginal,
  onEnd,
  endDisabled,
}: {
  mic: ReactNode;
  captionSize: CaptionSize;
  onCaptionSize: (size: CaptionSize) => void;
  transcriptOpen: boolean;
  onTranscript: () => void;
  linesCount: number;
  /** The live AI assistant panel (T-41). */
  assistantOpen: boolean;
  onAssistant: () => void;
  /** New notes since the panel was last open: a small amber dot. */
  assistantFresh: boolean;
  showOriginal: boolean;
  onShowOriginal: () => void;
  onEnd: () => void;
  endDisabled: boolean;
}) {
  return (
    <div
      role="toolbar"
      aria-label="Room controls"
      className="glass dock flex items-center justify-center gap-2 rounded-[2.25rem] px-2.5 py-2 sm:gap-4 sm:px-5 sm:py-2.5"
    >
      <div className="flex items-start justify-end gap-1.5 sm:gap-3 sm:pt-[1.1rem]">
        <CaptionSizeMenu value={captionSize} onChange={onCaptionSize} />
        <button
          type="button"
          onClick={onTranscript}
          aria-pressed={transcriptOpen}
          aria-label="Transcript"
          title="Transcript"
          className="dock-btn"
        >
          <span className="dock-ic">
            <TranscriptIcon />
            {linesCount > 0 && !transcriptOpen ? (
              <span
                aria-hidden="true"
                className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber px-1 text-[0.75rem] font-bold leading-none text-page"
              >
                {linesCount > 99 ? "99+" : linesCount}
              </span>
            ) : null}
          </span>
          <span className="dock-label" aria-hidden="true">Transcript</span>
        </button>
      </div>
      <div className="px-1">{mic}</div>
      <div className="flex items-start justify-start gap-1.5 sm:gap-3 sm:pt-[1.1rem]">
        <button
          type="button"
          onClick={onAssistant}
          aria-pressed={assistantOpen}
          aria-label={assistantFresh ? "AI assistant (new notes)" : "AI assistant"}
          title="AI assistant"
          className="dock-btn"
        >
          <span className="dock-ic">
            <AssistantIcon />
            {assistantFresh && !assistantOpen ? (
              <span aria-hidden="true" className="live-dot absolute right-1 top-1 size-2.5 rounded-full bg-amber" />
            ) : null}
          </span>
          <span className="dock-label" aria-hidden="true">AI notes</span>
        </button>
        <button
          type="button"
          onClick={onShowOriginal}
          aria-pressed={showOriginal}
          aria-label="Show original words"
          title="Show original words"
          className="dock-btn"
        >
          <span className="dock-ic">
            <OriginalIcon />
          </span>
          <span className="dock-label" aria-hidden="true">Original</span>
        </button>
        <span aria-hidden="true" className="dock-sep" />
        <button
          type="button"
          onClick={onEnd}
          disabled={endDisabled}
          aria-label="Leave or end the meeting"
          title="Leave or end the meeting"
          className="leave-btn"
        >
          <EndIcon />
          <span>Leave</span>
        </button>
      </div>
    </div>
  );
}

/** A: opens a small menu with the three caption sizes (Zerda's setting, T-37). */
function CaptionSizeMenu({
  value,
  onChange,
}: {
  value: CaptionSize;
  onChange: (size: CaptionSize) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label="Caption size"
        title="Caption size"
        onClick={() => setOpen((o) => !o)}
        className="dock-btn"
      >
        <span className="dock-ic">
          <TextSizeIcon />
        </span>
        <span className="dock-label" aria-hidden="true">Size</span>
      </button>
      {open ? (
        <div
          id={id}
          role="group"
          aria-label="Caption size"
          className="glass panel-up absolute bottom-[calc(100%+1rem)] left-0 flex items-center sm:left-1/2 sm:-translate-x-1/2 gap-1 rounded-full p-1.5 shadow-[0_18px_50px_rgb(0_0_0/0.5)]"
        >
          {CAPTION_SIZES.map((size) => {
            const active = value === size.id;
            return (
              <button
                key={size.id}
                type="button"
                aria-pressed={active}
                aria-label={size.name}
                title={size.name}
                onClick={() => {
                  onChange(size.id);
                  setOpen(false);
                }}
                className={
                  "min-h-11 min-w-12 rounded-full px-3 text-lg font-bold transition-colors " +
                  (active ? "bg-fg text-page" : "text-soft hover:bg-white/10 hover:text-fg")
                }
              >
                {size.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close caption size"
            className="flex size-11 items-center justify-center rounded-full text-muted hover:text-fg sm:hidden"
          >
            <CloseIcon />
          </button>
        </div>
      ) : null}
    </div>
  );
}
