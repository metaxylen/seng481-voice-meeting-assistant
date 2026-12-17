"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { KindIcon } from "@/components/Highlights";
import { AssistantIcon, CloseIcon, SendIcon } from "@/components/cinema/icons";
import {
  assistantNotice,
  cleanQuestion,
  MAX_QUESTION_CHARS,
  ownerLabel,
  presetQuestions,
  updatedAgo,
  waitingForAnswer,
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
*/

const UPDATE_TICK_MS = 10_000;

const sectionTitle = "font-display text-xs font-semibold uppercase tracking-[0.16em] text-muted";

export function AssistantPanel({
  assistant,
  selfName,
  canAsk,
  onAsk,
  draft,
  onDraft,
  onClose,
}: {
  assistant: AssistantState;
  selfName?: string;
  /** The socket is open and the assistant runs in this room. */
  canAsk: boolean;
  /** Sends the question; false when it could not be sent. */
  onAsk: (question: string) => boolean;
  /** The unsent question, kept by the room so closing the panel does not lose it. */
  draft: string;
  onDraft: (text: string) => void;
  onClose: () => void;
}) {
  const setDraft = onDraft;
  const [now, setNow] = useState(() => Date.now());
  const closeButton = useRef<HTMLButtonElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const notes = assistant.notes;
  const notice = assistantNotice(assistant);
  const waiting = waitingForAnswer(assistant);
  const off = assistant.available === false;

  // The latest onClose, so a room re-render (a new caption) does not re-run the focus effect
  // below and pull focus out of the question box while someone types.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  // Focus moves in on open and back on close; Escape closes (like the transcript drawer).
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

  // "updated 40 s ago" stays true while the panel is open.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), UPDATE_TICK_MS);
    return () => clearInterval(id);
  }, []);

  // A new question or answer scrolls into view.
  const answered = assistant.questions.filter((q) => q.answer !== null).length;
  useEffect(() => {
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

  return (
    <div className="fixed inset-0 z-40 flex justify-end lg:static lg:inset-auto lg:z-auto lg:h-full lg:w-[28rem] lg:flex-none xl:w-[30rem]">
      <div aria-hidden="true" onClick={onClose} className="backdrop-in absolute inset-0 bg-black/55 sm:bg-black/40 lg:hidden" />
      <aside
        role="dialog"
        aria-label="AI assistant"
        className="panel-right glass relative flex h-full w-full flex-col bg-[#131417]/92 sm:max-w-[26rem] sm:border-y-0 sm:border-r-0 lg:max-w-none max-sm:mt-12 max-sm:h-[calc(100%-3rem)] max-sm:rounded-t-3xl"
      >
        <header className="flex items-center gap-3 px-5 pb-3 pt-4">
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
            aria-label="Close AI assistant"
            className="ml-auto flex size-11 items-center justify-center rounded-full text-soft transition-colors hover:bg-white/10 hover:text-fg"
          >
            <CloseIcon />
          </button>
        </header>

        <div
          ref={thread}
          className="stage-scroll flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-5 pb-4"
        >
          {notice ? (
            <div
              role="status"
              className={
                "flex flex-col items-center gap-3 rounded-2xl px-6 py-8 text-center " +
                (off ? "my-auto" : "border border-white/10 bg-white/[0.03]")
              }
            >
              <span
                aria-hidden="true"
                className={
                  "flex size-12 items-center justify-center rounded-full " +
                  (off ? "bg-white/8 text-muted" : "bg-amber/12 text-amber")
                }
              >
                {off ? <AssistantIcon className="size-6" /> : <span className="live-dot size-3 rounded-full bg-amber" />}
              </span>
              <p className={"text-lg font-bold leading-snug " + (off ? "text-fg" : "text-soft")}>{notice}</p>
              {off ? (
                <p className="max-w-xs text-base leading-snug text-muted">
                  Captions, translation and the end-of-meeting summary still work.
                </p>
              ) : null}
            </div>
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
                  {assistant.questions.map((q) => (
                    <li key={q.id} className="flex flex-col gap-1.5">
                      <p className="self-end rounded-2xl rounded-br-md bg-white/10 px-3.5 py-2 text-base text-fg [overflow-wrap:anywhere]">
                        {q.question}
                      </p>
                      {q.answer === null ? (
                        <p className="flex items-center gap-2 text-base text-muted">
                          <span aria-hidden="true" className="live-dot size-2 rounded-full bg-amber" />
                          Thinking…
                        </p>
                      ) : (
                        <p className="hl-in rounded-2xl rounded-bl-md border border-line bg-page/70 px-3.5 py-2 text-base leading-snug text-fg [overflow-wrap:anywhere]">
                          {q.answer}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {presetQuestions(selfName).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={!canAsk || waiting}
                      onClick={() => ask(preset)}
                      className="min-h-11 rounded-full border border-white/15 px-4 text-base font-bold text-soft transition-colors hover:border-white/35 hover:text-fg disabled:opacity-40"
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
            className="flex flex-col gap-1 border-t border-white/10 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3"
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
            <p className="px-4 text-sm text-muted" aria-live="polite">
              {tooLong
                ? `Keep it under ${MAX_QUESTION_CHARS} characters.`
                : waiting
                  ? "One question at a time."
                  : "Answers come from what was said so far, in your language."}
            </p>
          </form>
        ) : null}
      </aside>
    </div>
  );
}
