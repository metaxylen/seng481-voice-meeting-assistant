"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from "react";
import { speakerTint } from "@/components/SpeakerChip";
import { CloseIcon, SendIcon } from "@/components/cinema/icons";
import { TINT_VAR } from "@/components/cinema/tint";
import { CHAT_MAX_CHARS, chatCounter, groupChat, toggleOriginal } from "@/lib/chat";
import type { ChatServerMessage } from "@/lib/protocol";

/** The attribute on buttons that open the chat: a click on one is not an outside click. */
export const CHAT_OPENER = "data-chat-opener";

/**
 * Translated text chat (T-60). Everyone writes in their own language and reads every message in
 * theirs; "Show original" under a message shows what was typed. From 1024 px a non-modal drawer on
 * the right (the people panel's place); below that a modal bottom sheet. Enter sends, Shift+Enter
 * starts a new line. Escape closes it (the room's layer order).
 */
export function ChatPanel({
  messages,
  selfId,
  wide,
  canSend,
  limited,
  onSend,
  onClose,
}: {
  messages: ChatServerMessage[];
  selfId: string | null;
  wide: boolean;
  /** False while the socket is down or the meeting ended. */
  canSend: boolean;
  /** Counts the server's rate-limit refusals (`chat_limit`). */
  limited: number;
  onSend: (text: string) => boolean;
  onClose: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState("");
  const [lastSent, setLastSent] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [originals, setOriginals] = useState<ReadonlySet<string>>(() => new Set());
  // A refusal for the rate limit: the message was dropped, so put it back in the field.
  const [seenLimited, setSeenLimited] = useState(limited);
  if (limited !== seenLimited) {
    setSeenLimited(limited);
    setNote("Too many messages. Wait a moment, then send again.");
    if (draft.trim() === "") setDraft(lastSent);
  }

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    field.current?.focus();
    function onPointer(e: PointerEvent) {
      // The drawer stays open while you use the room; only the phone sheet closes on a tap outside.
      if (wide) return;
      const target = e.target as Element | null;
      if (!target || panel.current?.contains(target) || target.closest(`[${CHAT_OPENER}]`)) return;
      onClose();
    }
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      before?.focus?.();
    };
  }, [onClose, wide]);

  // The drawer ends 1 rem above the assistant corner card as it really is (its height follows
  // its notes), not above the tallest card it could be. Null: no card, the CSS place applies.
  const [cardGap, setCardGap] = useState<number | null>(null);
  useEffect(() => {
    const root = panel.current?.closest(".cinema");
    if (!wide || !root) return;
    let sizes: ResizeObserver | null = null;
    let frame = 0;
    const measure = () => {
      const card = root.querySelector(".assistant-card");
      setCardGap(card ? Math.max(0, window.innerHeight - card.getBoundingClientRect().top) : null);
    };
    const watch = () => {
      sizes?.disconnect();
      const card = root.querySelector(".assistant-card");
      sizes = new ResizeObserver(measure);
      if (card) sizes.observe(card);
      else frame = window.requestAnimationFrame(measure);
    };
    // The card mounts, unmounts or turns into its pill when data-card changes on the room.
    const mounts = new MutationObserver(() => window.requestAnimationFrame(watch));
    mounts.observe(root, { attributes: true, attributeFilter: ["data-card"] });
    window.addEventListener("resize", measure);
    watch();
    return () => {
      sizes?.disconnect();
      mounts.disconnect();
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
    };
  }, [wide]);

  // Keep the newest message in view, unless you scrolled up to read older ones.
  // `messages` only changes when a message arrives (lib/chat.ts appendChat).
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    const mine = messages.at(-1)?.participant_id === selfId;
    if (nearBottom || mine) el.scrollTop = el.scrollHeight;
  }, [messages, selfId]);

  const text = draft.trim();
  const tooLong = text.length > CHAT_MAX_CHARS;
  const counter = chatCounter(draft);

  function send(e?: FormEvent) {
    e?.preventDefault();
    if (!text || tooLong) return;
    if (!canSend || !onSend(text)) {
      setNote("Not sent: the connection is down. Reconnect and try again.");
      return;
    }
    setLastSent(text);
    setDraft("");
    setNote(null);
  }

  function onFieldKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  }

  // The phone sheet is modal: Tab and Shift+Tab stay inside it.
  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (wide || e.key !== "Tab" || !panel.current) return;
    const items = [
      ...panel.current.querySelectorAll<HTMLElement>("button:not([disabled]), textarea, [href], [tabindex]:not([tabindex='-1'])"),
    ];
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  const groups = groupChat(messages);
  return (
    <div className="chat-layer" data-wide={wide}>
      {wide ? null : <div aria-hidden="true" className="chat-backdrop backdrop-in" />}
      <aside
        ref={panel}
        role={wide ? "complementary" : "dialog"}
        aria-modal={wide ? undefined : true}
        aria-labelledby="chat-panel-title"
        onKeyDown={onKeyDown}
        className="chat-panel glass glass-solid"
        style={wide && cardGap !== null ? { bottom: cardGap + 16 } : undefined}
      >
        {wide ? null : <span aria-hidden="true" className="chat-handle" />}
        <header className="chat-head flex items-center gap-3 px-5 pb-1 pt-4">
          <div className="min-w-0">
            <h2 id="chat-panel-title" className="text-xl font-bold tracking-tight text-fg">
              Chat
            </h2>
            <p className="chat-sub text-sm text-muted">Everyone reads it in their language</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat"
            className="ml-auto flex size-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-white/10 hover:text-fg"
          >
            <CloseIcon />
          </button>
        </header>
        <ol ref={list} role="log" aria-label="Chat messages" className="chat-list">
          {groups.length === 0 ? (
            <li className="chat-empty">No messages yet. Write in your own language: everyone reads it in theirs.</li>
          ) : null}
          {groups.map((group) => {
            const own = group.participantId === selfId;
            const tint = speakerTint(group.name, own);
            return (
              <li
                key={group.key}
                className="chat-group"
                data-own={own}
                style={{ "--tint": TINT_VAR[tint] } as CSSProperties}
              >
                <p className="chat-name">
                  {own ? "You" : group.name}
                  <span className="chat-lang" aria-label={`writes in ${group.messages[0].source_language}`}>
                    {group.messages[0].source_language}
                  </span>
                </p>
                <ul className="chat-bubbles">
                  {group.messages.map((m) => (
                    <ChatBubble
                      key={m.id}
                      message={m}
                      own={own}
                      showOriginal={originals.has(m.id)}
                      onToggle={() => setOriginals((open) => toggleOriginal(open, m.id))}
                    />
                  ))}
                </ul>
              </li>
            );
          })}
        </ol>
        <form onSubmit={send} className="chat-form">
          {note ? (
            <p role="status" className="chat-note">
              {note}
            </p>
          ) : null}
          <div className="flex items-end gap-2">
            <label htmlFor="chat-field" className="sr-only">
              Message
            </label>
            <textarea
              id="chat-field"
              ref={field}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onFieldKey}
              rows={1}
              placeholder={canSend ? "Write a message" : "Chat is unavailable right now"}
              aria-describedby={counter ? "chat-counter" : undefined}
              aria-invalid={tooLong || undefined}
              className="chat-field"
            />
            <button
              type="submit"
              disabled={!text || tooLong || !canSend}
              aria-label="Send message"
              title="Send (Enter)"
              className="chat-send"
            >
              <SendIcon />
            </button>
          </div>
          <p className="chat-hint">
            <span>Enter sends, Shift+Enter adds a line</span>
            {counter ? (
              <span id="chat-counter" className="tabular-nums" data-over={tooLong}>
                {counter}
              </span>
            ) : null}
          </p>
        </form>
      </aside>
    </div>
  );
}

function ChatBubble({
  message,
  own,
  showOriginal,
  onToggle,
}: {
  message: ChatServerMessage;
  own: boolean;
  showOriginal: boolean;
  onToggle: () => void;
}) {
  const otherLanguage = message.source_language !== message.target_language;
  const failed = otherLanguage && !message.translated;
  const time = new Date(message.ts * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return (
    <li className="chat-bubble" data-own={own}>
      <p className="chat-text" lang={message.target_language}>
        {message.text}
      </p>
      {showOriginal ? (
        <p className="chat-original" lang={message.source_language}>
          <span className="chat-lang">{message.source_language}</span>
          {message.original}
        </p>
      ) : null}
      <p className="chat-meta">
        <time dateTime={new Date(message.ts * 1000).toISOString()}>{time}</time>
        {message.translated ? (
          <button type="button" onClick={onToggle} aria-pressed={showOriginal} className="chat-toggle">
            {showOriginal ? "Hide original" : `Show original (${message.source_language})`}
          </button>
        ) : null}
        {failed ? <span>Not translated: original ({message.source_language})</span> : null}
      </p>
    </li>
  );
}
