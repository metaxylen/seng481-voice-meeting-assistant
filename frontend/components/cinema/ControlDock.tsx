"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { CHAT_OPENER } from "@/components/cinema/ChatPanel";
import { AssistantIcon, ChatIcon, CloseIcon, EndIcon, MoreIcon, OriginalIcon, TextSizeIcon, TranscriptIcon } from "@/components/cinema/icons";
import { CAPTION_SIZES, type CaptionSize } from "@/lib/captionSize";

/**
 * The small floating cluster at the bottom: caption size, transcript, mic, camera, AI notes,
 * chat, original words, zen, shortcuts, end. On phones the row must stay inside its pill from
 * 320 px (see lib/dockFit.ts), so caption size, chat and original words live in a More menu
 * there, and zen and shortcuts (keyboard-only) are hidden. The keyboard shortcuts work on every size.
 */
export function ControlDock({
  mic,
  camera,
  captionSize,
  onCaptionSize,
  transcriptOpen,
  onTranscript,
  linesCount,
  assistantOpen,
  onAssistant,
  assistantFresh,
  chatOpen,
  onChat,
  chatUnread,
  showOriginal,
  onShowOriginal,
  zenMode,
  onZenMode,
  onShortcuts,
  onEnd,
  endDisabled,
}: {
  mic: ReactNode;
  /** The camera button (T-50), next to the microphone. */
  camera?: ReactNode;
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
  /** The translated text chat (T-60) and how many messages from others came in while it was closed. */
  chatOpen: boolean;
  onChat: () => void;
  chatUnread: number;
  showOriginal: boolean;
  onShowOriginal: () => void;
  /** Hide top bar and people strip to focus solely on live captions. */
  zenMode: boolean;
  onZenMode: () => void;
  /** Open the keyboard shortcuts dialog. */
  onShortcuts: () => void;
  onEnd: () => void;
  endDisabled: boolean;
}) {
  return (
    <div
      role="toolbar"
      aria-label="Room controls"
      className="glass dock flex max-w-full items-center justify-center gap-1 sm:grid sm:grid-cols-[1fr_auto_1fr] rounded-full px-1.5 py-1.5 sm:gap-4 sm:px-4 sm:py-2.5"
    >
      <div className="flex items-center justify-end gap-1 sm:gap-2.5">
        <CaptionSizeMenu value={captionSize} onChange={onCaptionSize} className="dock-btn-desktop" />
        <button
          type="button"
          onClick={onTranscript}
          aria-pressed={transcriptOpen}
          aria-label="Transcript"
          title="Transcript (T)"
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
        <button
          type="button"
          onClick={onZenMode}
          aria-pressed={zenMode}
          aria-label={zenMode ? "Exit Zen focus mode" : "Enter Zen focus mode"}
          title="Zen focus mode (Z)"
          className="dock-btn dock-btn-desktop"
        >
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {zenMode ? (
              <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
            ) : (
              <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
            )}
          </svg>
        </button>
      </div>
      <div className="flex items-center gap-1 sm:gap-2.5 sm:px-1">
        {mic}
        {camera}
      </div>
      <div className="flex items-center justify-start gap-1 sm:gap-2.5">
        <button
          type="button"
          onClick={onAssistant}
          aria-pressed={assistantOpen}
          aria-label={assistantFresh ? "AI assistant (new notes)" : "AI assistant"}
          title="AI assistant (A)"
          className="dock-btn relative"
        >
          <AssistantIcon />
          {assistantFresh && !assistantOpen ? (
            <span aria-hidden="true" className="live-dot absolute right-1 top-1 size-2.5 rounded-full bg-amber" />
          ) : null}
        </button>
        <button
          type="button"
          onClick={onChat}
          aria-pressed={chatOpen}
          aria-label={chatUnread > 0 && !chatOpen ? `Chat (${chatUnread} new)` : "Chat"}
          title="Chat (C)"
          className="dock-btn dock-btn-desktop relative"
          {...{ [CHAT_OPENER]: "" }}
        >
          <ChatIcon />
          {chatUnread > 0 && !chatOpen ? <UnreadBadge count={chatUnread} /> : null}
        </button>
        <button
          type="button"
          onClick={onShowOriginal}
          aria-pressed={showOriginal}
          aria-label="Show original words"
          title="Show original words (O)"
          className="dock-btn dock-btn-desktop"
        >
          <OriginalIcon />
        </button>
        <MoreMenu
          captionSize={captionSize}
          onCaptionSize={onCaptionSize}
          showOriginal={showOriginal}
          onShowOriginal={onShowOriginal}
          chatOpen={chatOpen}
          onChat={onChat}
          chatUnread={chatUnread}
        />
        <button
          type="button"
          onClick={onShortcuts}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
          className="dock-btn dock-btn-desktop font-display text-base font-bold"
        >
          ?
        </button>
        <button
          type="button"
          onClick={onEnd}
          disabled={endDisabled}
          aria-label="Leave or end the meeting"
          title="Leave or end the meeting"
          className="flex size-12 shrink-0 items-center justify-center rounded-full bg-danger text-page transition-[transform,filter] hover:brightness-110 active:scale-[0.94] disabled:cursor-not-allowed disabled:opacity-40 max-[481px]:size-10"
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
  className = "",
}: {
  value: CaptionSize;
  onChange: (size: CaptionSize) => void;
  className?: string;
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
    <div ref={root} className={`relative ${className}`}>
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
          className="glass glass-solid panel-up absolute bottom-[calc(100%+1rem)] left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full p-1.5 shadow-[0_18px_50px_rgb(0_0_0/0.5)]"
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

/** Phones only: caption size and "Show original words" in one small menu, so the dock fits at 320 px. */
/** The amber count on a dock button: new messages since the panel was last open. */
function UnreadBadge({ count }: { count: number }) {
  return (
    <span
      aria-hidden="true"
      className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber px-1 text-[0.75rem] font-bold leading-none text-page"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

function MoreMenu({
  captionSize,
  onCaptionSize,
  showOriginal,
  onShowOriginal,
  chatOpen,
  onChat,
  chatUnread,
}: {
  captionSize: CaptionSize;
  onCaptionSize: (size: CaptionSize) => void;
  showOriginal: boolean;
  onShowOriginal: () => void;
  chatOpen: boolean;
  onChat: () => void;
  chatUnread: number;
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
    <div ref={root} className="relative dock-btn-phone">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={chatUnread > 0 && !chatOpen ? `More controls (${chatUnread} new chat messages)` : "More controls"}
        title="More controls"
        onClick={() => setOpen((o) => !o)}
        className="dock-btn relative"
      >
        <MoreIcon />
        {chatUnread > 0 && !chatOpen ? (
          <span aria-hidden="true" className="live-dot absolute right-1 top-1 size-2.5 rounded-full bg-amber" />
        ) : null}
      </button>
      {open ? (
        <div id={id} role="group" aria-label="More controls" className="glass glass-solid panel-up dock-more-panel">
          <div role="group" aria-label="Caption size" className="flex items-center gap-1">
            {CAPTION_SIZES.map((size) => {
              const active = captionSize === size.id;
              return (
                <button
                  key={size.id}
                  type="button"
                  aria-pressed={active}
                  aria-label={size.name}
                  title={size.name}
                  onClick={() => onCaptionSize(size.id)}
                  className={
                    "min-h-11 min-w-12 flex-1 rounded-full px-3 text-lg font-bold transition-colors " +
                    (active ? "bg-fg text-page" : "text-soft hover:bg-white/10 hover:text-fg")
                  }
                >
                  {size.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            aria-pressed={showOriginal}
            onClick={onShowOriginal}
            className={
              "flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-base font-semibold transition-colors " +
              (showOriginal ? "bg-fg text-page" : "text-soft hover:bg-white/10 hover:text-fg")
            }
          >
            <OriginalIcon className="size-5" />
            Show original words
          </button>
          <button
            type="button"
            aria-pressed={chatOpen}
            onClick={() => {
              setOpen(false);
              onChat();
            }}
            className={
              "flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-base font-semibold transition-colors " +
              (chatOpen ? "bg-fg text-page" : "text-soft hover:bg-white/10 hover:text-fg")
            }
            {...{ [CHAT_OPENER]: "" }}
          >
            <ChatIcon className="size-5" />
            Chat
            {chatUnread > 0 && !chatOpen ? (
              <span className="rounded-full bg-amber px-1.5 text-[0.75rem] font-bold leading-5 text-page">
                {chatUnread > 99 ? "99+" : chatUnread} new
              </span>
            ) : null}
          </button>
        </div>
      ) : null}
    </div>
  );
}
