"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { KindIcon } from "@/components/Highlights";
import { AssistantIcon, CloseIcon, SendIcon } from "@/components/cinema/icons";
import {
  assistantNotice,
  CARD_ROOM_QUERY,
  cardMaxHeight,
  cleanQuestion,
  MAX_QUESTION_CHARS,
  ownerLabel,
  presetQuestions,
  questionStatus,
  stillThinking,
  TIMEOUT_NOTICE,
  trackAsked,
  updatedAgo,
  type AssistantState,
} from "@/lib/assistant";

/*
  The live AI assistant (T-41). Modelled on what meeting tools already do during a call:
  - Otter and Fireflies show a short running summary with action items that carry an owner and a
    due date, so the notes come first here, in that order (summary, decisions, action items).
  - Zoom AI Companion's in-meeting questions open in a side panel with one-tap presets ("Catch me
    up", "What are the action items?", "Was my name mentioned?") and keep earlier answers in the
    panel; "Ask the meeting" below works the same way.
  The notes arrive in the reader's own language, at most every 30 s (the backend's rate limit).
  From 1024 px wide the same content is a card that stays in the bottom-right corner (mode "card"),
  collapsible to a pill; below that it is the drawer. The component stays mounted in every mode so
  the "asked at" bookkeeping for the 15 s answer timeout survives opening and closing.
*/

const UPDATE_TICK_MS = 10_000;
const THINKING_TICK_MS = 1_000;

export type AssistantMode = "drawer" | "card" | "pill" | "hidden";

const sectionTitle = "font-display text-xs font-semibold uppercase tracking-[0.16em] text-muted";

export function AssistantPanel({
  assistant,
  selfName,
  canAsk,
  onAsk,
  onClose,
  mode,
  fresh = false,
  onExpand,
}: {
  assistant: AssistantState;
  selfName?: string;
  /** The socket is open and the assistant runs in this room. */
  canAsk: boolean;
  /** Sends the question; false when it could not be sent. */
  onAsk: (question: string) => boolean;
  /** Closes the drawer, or collapses the card to its pill. */
  onClose: () => void;
  mode: AssistantMode;
  /** New notes arrived while the card is a pill. */
  fresh?: boolean;
  /** The pill was pressed. */
  onExpand?: () => void;
}) {
  const drawer = mode === "drawer";
  const [draft, setDraft] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const closeButton = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const notes = assistant.notes;
  const notice = assistantNotice(assistant);
  const [seen, setSeen] = useState<Record<string, number>>({});
  // Adjusted during render (not in an effect): remembers when each question was first shown.
  const nextSeen = trackAsked(seen, assistant.questions, now);
  if (nextSeen !== seen) setSeen(nextSeen);
  const waiting = stillThinking(assistant.questions, seen, now);
  const off = assistant.available === false;

  // The latest onClose, so a room re-render (a new caption) does not re-run the focus effect
  // below and pull focus out of the question box while someone types.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  // Focus moves in on open and back on close; Escape closes (like the transcript drawer).
  useEffect(() => {
    if (!drawer) return;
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
  }, [drawer]);

  // Beside the captions and dock (>= 1280 px) the card keeps its top below the camera tiles and avatars
  // that share its columns; its notes area scrolls instead.
  const floating = mode === "card";
  useEffect(() => {
    const el = card.current;
    const room = el?.closest(".cinema");
    if (!floating || !el || !room) return;
    let frame: ReturnType<typeof setTimeout> | undefined;
    const sizes = new ResizeObserver(() => schedule());
    function fit() {
      frame = undefined;
      if (!el || !room) return;
      if (!window.matchMedia(CARD_ROOM_QUERY).matches) {
        el.style.maxHeight = "";
        return;
      }
      const box = el.getBoundingClientRect();
      const obstacles = [...room.querySelectorAll(".vgrid-wrap, .vtile, section[aria-label='People'] > *")];
      obstacles.forEach((n) => sizes.observe(n)); // re-fit when a tile's size settles (observing twice is a no-op)
      const bottoms = obstacles
        .filter((n) => !n.classList.contains("vgrid-wrap"))
        .map((n) => n.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.left < box.right && r.right > box.left)
        .map((r) => r.bottom);
      const max = cardMaxHeight(window.innerHeight, bottoms);
      const next = max === null ? "" : `${max}px`;
      if (next === el.style.maxHeight) return;
      el.style.maxHeight = next;
      // Tiles keep resizing for a moment after a resize: look once more until the height holds.
      setTimeout(schedule, 250);
    }
    function schedule() {
      frame ??= setTimeout(fit, 30);
    }
    schedule();
    window.addEventListener("resize", schedule);
    sizes.observe(room);
    const watcher = new MutationObserver(schedule);
    watcher.observe(room, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-hero", "data-count"] });
    return () => {
      window.removeEventListener("resize", schedule);
      watcher.disconnect();
      sizes.disconnect();
      clearTimeout(frame);
    };
  }, [floating]);

  // "updated 40 s ago" stays true while the panel is open.
  // While a question is on its way the clock ticks every second so the 15 s timeout shows on time.
  const pending = assistant.questions.some((q) => q.answer === null);
  useEffect(() => {
    if (mode === "hidden") return;
    const id = setInterval(() => setNow(Date.now()), pending ? THINKING_TICK_MS : UPDATE_TICK_MS);
    return () => clearInterval(id);
  }, [pending, mode]);

  // A new question or answer scrolls into view.
  const answered = assistant.questions.filter((q) => q.answer !== null).length;
  // Not on first show: the card opens at the top, where the live notes are.
  const lastCount = useRef(assistant.questions.length + answered);
  useEffect(() => {
    const count = assistant.questions.length + answered;
    if (count === lastCount.current) return;
    lastCount.current = count;
    const el = thread.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [assistant.questions.length, answered]);

  function ask(text: string) {
    const question = cleanQuestion(text);
    if (!question || waiting || !canAsk) return;
    if (onAsk(question)) setDraft("");
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    ask(draft);
  }

  const tooLong = draft.length > MAX_QUESTION_CHARS;

  if (mode === "hidden") return null;

  if (mode === "pill") {
    return (
      <button
        type="button"
        onClick={onExpand}
        aria-label={fresh ? "Show AI notes (new notes)" : "Show AI notes"}
        title="AI notes (A)"
        className="assistant-pill glass dock fixed bottom-6 right-4 z-20 flex min-h-11 items-center gap-2 rounded-full px-4 text-base font-bold text-soft transition-colors hover:bg-white/12 hover:text-fg"
      >
        <AssistantIcon className="size-5 text-amber" />
        AI notes
        {fresh ? <span aria-hidden="true" className="live-dot size-2.5 rounded-full bg-amber" /> : null}
      </button>
    );
  }

  const panel = (
    <>
        <header className={"flex items-center gap-3 pb-3 " + (drawer ? "px-5 pt-4" : "px-4 pt-3.5")}>
          <span className="flex size-9 items-center justify-center rounded-full bg-amber/12 text-amber">
            <AssistantIcon className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col">
            <h2 className="text-xl font-bold tracking-tight text-fg">AI assistant</h2>
            <p className="text-sm text-muted" aria-live="polite">
              {notes ? `Live notes · updated ${updatedAgo(notes.ts, now)}` : off ? "Not available" : "Listening"}
            </p>
          </div>
          <button
            ref={closeButton}
            type="button"
            onClick={onClose}
            aria-label={drawer ? "Close AI assistant" : "Minimise AI notes"}
            title={drawer ? undefined : "Minimise (A)"}
            className="ml-auto flex size-11 items-center justify-center rounded-full text-soft transition-colors hover:bg-white/10 hover:text-fg"
          >
            {drawer ? (
              <CloseIcon />
            ) : (
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5">
                <path d="m5 7.5 5 5 5-5" />
              </svg>
            )}
          </button>
        </header>

        <div
          ref={thread}
          className={
            "stage-scroll flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain pb-4 " +
            (drawer ? "px-5" : "px-4")
          }
        >
          {notice ? (
            <p
              role="status"
              className={
                "rounded-xl border border-dashed px-4 py-4 text-base leading-relaxed " +
                (off ? "border-white/20 text-soft" : "border-white/15 text-muted")
              }
            >
              {notice}
              {off ? (
                <span className="mt-1 block text-sm text-muted">
                  Captions, translation and the end-of-meeting summary still work.
                </span>
              ) : null}
            </p>
          ) : null}

          {notes ? (
            <>
              <section aria-labelledby="ai-summary" className="flex flex-col gap-2">
                <h3 id="ai-summary" className={sectionTitle}>
                  Summary so far
                </h3>
                {/* Re-keyed per update so the new text fades in. */}
                <p key={notes.ts} className="hl-in text-lg leading-snug text-fg [overflow-wrap:anywhere]">
                  {notes.text}
                </p>
              </section>

              <section aria-labelledby="ai-decisions" className="flex flex-col gap-2">
                <h3 id="ai-decisions" className={`${sectionTitle} flex items-center gap-2`}>
                  <KindIcon kind="decision" className="size-3.5" />
                  Decisions
                  <span className="tabular-nums">{notes.decisions.length}</span>
                </h3>
                {notes.decisions.length > 0 ? (
                  <ul className="flex flex-col gap-1.5">
                    {notes.decisions.map((d, i) => (
                      <li key={`${i}-${d}`} className="flex gap-2 text-base leading-snug text-fg">
                        <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-soft" />
                        <span className="[overflow-wrap:anywhere]">{d}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-base text-muted">None yet.</p>
                )}
              </section>

              <section aria-labelledby="ai-actions" className="flex flex-col gap-2">
                <h3 id="ai-actions" className={`${sectionTitle} flex items-center gap-2`}>
                  <KindIcon kind="action" className="size-3.5" />
                  Action items
                  <span className="tabular-nums">{notes.action_items.length}</span>
                </h3>
                {notes.action_items.length > 0 ? (
                  <ul className="flex flex-col gap-2">
                    {notes.action_items.map((item, i) => {
                      const owner = ownerLabel(item, selfName);
                      return (
                        <li
                          key={`${i}-${item.task}`}
                          className="flex flex-col gap-1.5 rounded-xl border border-line bg-page/70 px-3.5 py-2.5"
                        >
                          <span className="text-base leading-snug text-fg [overflow-wrap:anywhere]">{item.task}</span>
                          <span className="flex flex-wrap items-center gap-2 text-sm">
                            <span
                              className={
                                "rounded-full px-2.5 py-0.5 font-bold " +
                                (owner === "You"
                                  ? "bg-amber text-page"
                                  : item.owner
                                    ? "bg-white/10 text-fg"
                                    : "border border-dashed border-white/20 text-muted")
                              }
                            >
                              {owner}
                            </span>
                            {item.due ? (
                              <span className="rounded-md border border-line px-2 py-0.5 font-bold text-soft">
                                {item.due}
                              </span>
                            ) : null}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="text-base text-muted">None yet.</p>
                )}
              </section>
            </>
          ) : null}

          {!off ? (
            <section aria-labelledby="ai-ask" className="flex flex-col gap-3">
              <h3 id="ai-ask" className={sectionTitle}>
                Ask the meeting
              </h3>
              {assistant.questions.length > 0 ? (
                <ul role="log" aria-label="Questions and answers" className="flex flex-col gap-3">
                  {assistant.questions.map((q) => {
                    const status = questionStatus(q, seen, now);
                    return (
                    <li key={q.id} className="flex flex-col gap-1.5">
                      <p className="self-end rounded-2xl rounded-br-md bg-white/10 px-3.5 py-2 text-base text-fg [overflow-wrap:anywhere]">
                        {q.question}
                      </p>
                      {status === "thinking" ? (
                        <p className="flex items-center gap-2 text-base text-muted">
                          <span aria-hidden="true" className="live-dot size-2 rounded-full bg-amber" />
                          Thinking…
                        </p>
                      ) : status === "timeout" ? (
                        <p role="status" className="rounded-2xl rounded-bl-md border border-dashed border-white/20 px-3.5 py-2 text-base text-soft">
                          {TIMEOUT_NOTICE}
                        </p>
                      ) : (
                        <p className="hl-in rounded-2xl rounded-bl-md border border-line bg-page/70 px-3.5 py-2 text-base leading-snug text-fg [overflow-wrap:anywhere]">
                          {q.answer}
                        </p>
                      )}
                    </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {presetQuestions(selfName).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={!canAsk || waiting}
                      onClick={() => ask(preset)}
                      className={
                        "rounded-full border border-white/15 font-bold " +
                        (drawer ? "min-h-11 px-4 text-base" : "min-h-9 px-3 text-sm") +
                        " text-soft transition-colors hover:border-white/35 hover:text-fg disabled:opacity-40"
                      }
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              )}
            </section>
          ) : null}
        </div>

        {!off ? (
          <form
            onSubmit={onSubmit}
            className={
              "flex flex-col gap-1 border-t border-white/10 px-4 pt-3 " +
              (drawer ? "pb-[max(1rem,env(safe-area-inset-bottom))]" : "pb-3")
            }
          >
            <label className="flex min-h-12 items-center gap-2 rounded-full bg-white/6 pl-4 pr-1.5 focus-within:ring-2 focus-within:ring-amber">
              <span className="sr-only">Ask the meeting</span>
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="What did we decide about…?"
                maxLength={MAX_QUESTION_CHARS + 20}
                disabled={!canAsk}
                className="min-w-0 flex-1 bg-transparent text-base text-fg placeholder:text-muted focus:outline-none focus-visible:outline-none! disabled:opacity-50"
              />
              <button
                type="submit"
                aria-label="Ask"
                disabled={!canAsk || waiting || !cleanQuestion(draft)}
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber text-page transition-[filter] hover:brightness-110 disabled:bg-white/10 disabled:text-muted"
              >
                <SendIcon />
              </button>
            </label>
            <p className={"px-4 text-sm text-muted" + (drawer || tooLong || waiting ? "" : " sr-only")} aria-live="polite">
              {tooLong
                ? `Keep it under ${MAX_QUESTION_CHARS} characters.`
                : waiting
                  ? "One question at a time."
                  : "Answers come from what was said so far, in your language."}
            </p>
          </form>
        ) : null}
    </>
  );

  if (!drawer) {
    return (
      <aside
        ref={card}
        aria-label="AI assistant"
        className="assistant-card glass dock fixed bottom-6 right-4 z-20 flex flex-col overflow-hidden rounded-3xl bg-[#131417]/88"
      >
        {panel}
      </aside>
    );
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div aria-hidden="true" onClick={onClose} className="backdrop-in absolute inset-0 bg-black/55 sm:bg-black/40" />
      <aside
        role="dialog"
        aria-label="AI assistant"
        className="panel-right glass relative flex h-full w-full flex-col bg-[#131417]/92 sm:max-w-[26rem] sm:border-y-0 sm:border-r-0 lg:max-w-[30rem] max-sm:mt-12 max-sm:h-[calc(100%-3rem)] max-sm:rounded-t-3xl"
      >
        {panel}
      </aside>
    </div>
  );
}
