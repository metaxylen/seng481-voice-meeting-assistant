"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { CloseIcon, EndIcon, OriginalIcon, TextSizeIcon, TranscriptIcon } from "@/components/cinema/icons";
import { CAPTION_SIZES, type CaptionSize } from "@/lib/captionSize";

/** The small floating cluster at the bottom: caption size, transcript, mic, original words, end. */
export function ControlDock({
  mic,
  captionSize,
  onCaptionSize,
  transcriptOpen,
  onTranscript,
  linesCount,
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
  showOriginal: boolean;
  onShowOriginal: () => void;
  onEnd: () => void;
  endDisabled: boolean;
}) {
  return (
    <div
      role="toolbar"
      aria-label="Room controls"
      className="glass dock grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-full px-2.5 py-2 sm:gap-4 sm:px-4 sm:py-2.5"
    >
      <div className="flex items-center justify-end gap-1.5 sm:gap-2.5">
        <CaptionSizeMenu value={captionSize} onChange={onCaptionSize} />
        <button
          type="button"
          onClick={onTranscript}
          aria-pressed={transcriptOpen}
          aria-label="Transcript"
          title="Transcript"
          className="dock-btn relative"
        >
          <TranscriptIcon />
          {linesCount > 0 && !transcriptOpen ? (
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber px-1 text-[0.75rem] font-bold leading-none text-page"
            >
              {linesCount > 99 ? "99+" : linesCount}
            </span>
          ) : null}
        </button>
      </div>
      <div className="px-1">{mic}</div>
      <div className="flex items-center justify-start gap-1.5 sm:gap-2.5">
        <button
          type="button"
          onClick={onShowOriginal}
          aria-pressed={showOriginal}
          aria-label="Show original words"
          title="Show original words"
          className="dock-btn"
        >
          <OriginalIcon />
        </button>
        <button
          type="button"
          onClick={onEnd}
          disabled={endDisabled}
          aria-label="Leave or end the meeting"
          title="Leave or end the meeting"
          className="flex size-12 items-center justify-center rounded-full bg-danger text-page transition-[transform,filter] hover:brightness-110 active:scale-[0.94] disabled:cursor-not-allowed disabled:opacity-40 max-[480px]:size-11"
        >
          <EndIcon />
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
        <TextSizeIcon />
      </button>
      {open ? (
        <div
          id={id}
          role="group"
          aria-label="Caption size"
          className="glass panel-up absolute bottom-[calc(100%+1rem)] left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full p-1.5 shadow-[0_18px_50px_rgb(0_0_0/0.5)]"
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
