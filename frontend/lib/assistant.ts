// The live AI assistant panel (T-41): notes that refresh during the meeting and "ask the meeting".
// Pure helpers and state; the panel is components/AssistantPanel.tsx.

import type { ActionItem, AnswerMessage, LiveSummaryMessage } from "@/lib/protocol";

/** The backend refuses longer questions (DESIGN.md section 6, `ask`). */
export const MAX_QUESTION_CHARS = 300;

export const OFF_NOTICE = "AI assistant needs a Gemini key.";
export const WAITING_NOTICE = "Notes appear here a few seconds after someone speaks.";

export type AssistantQuestion = {
  id: string;
  question: string;
  /** null while the answer is on its way. */
  answer: string | null;
};

export type AssistantState = {
  /** From `joined`: null before the server answered, false when no AI runs in this room. */
  available: boolean | null;
  notes: LiveSummaryMessage | null;
  questions: AssistantQuestion[];
};

export const initialAssistantState: AssistantState = { available: null, notes: null, questions: [] };

/** One-tap questions, like the presets in Zoom AI Companion's in-meeting questions. */
export function presetQuestions(selfName?: string): string[] {
  return [
    "Catch me up",
    "What are the action items?",
    selfName ? `Was my name (${selfName}) mentioned?` : "Was my name mentioned?",
  ];
}

/** The question as it will be sent, or null when it is empty or too long. */
export function cleanQuestion(text: string): string | null {
  const question = text.replace(/\s+/g, " ").trim();
  if (question.length === 0 || question.length > MAX_QUESTION_CHARS) return null;
  return question;
}

export function addQuestion(state: AssistantState, id: string, question: string): AssistantState {
  return { ...state, questions: [...state.questions, { id, question, answer: null }] };
}

/** Fills in the matching question; an answer to a question we do not know is ignored. */
export function addAnswer(state: AssistantState, msg: AnswerMessage): AssistantState {
  if (!state.questions.some((q) => q.id === msg.question_id)) return state;
  return {
    ...state,
    questions: state.questions.map((q) => (q.id === msg.question_id ? { ...q, answer: msg.text } : q)),
  };
}

/** Whether to ask is allowed right now: one question at a time, like the backend. */
export function waitingForAnswer(state: AssistantState): boolean {
  return state.questions.some((q) => q.answer === null);
}

/** "You" for your own tasks, the owner's name, or "No owner yet". */
export function ownerLabel(item: ActionItem, selfName?: string): string {
  const owner = item.owner?.trim();
  if (!owner) return "No owner yet";
  if (selfName && owner.toLocaleLowerCase() === selfName.trim().toLocaleLowerCase()) return "You";
  return owner;
}

/** "just now", "40 s ago", "3 min ago". `ts` is in seconds (server time), `nowMs` from Date.now(). */
export function updatedAgo(ts: number, nowMs: number): string {
  const seconds = Math.max(0, Math.round(nowMs / 1000 - ts));
  if (seconds < 10) return "just now";
  if (seconds < 60) return `${seconds} s ago`;
  return `${Math.floor(seconds / 60)} min ago`;
}

/** What the panel says instead of notes, or null when there are notes to show. */
export function assistantNotice(state: AssistantState): string | null {
  if (state.available === false) return OFF_NOTICE;
  if (!state.notes) return WAITING_NOTICE;
  return null;
}

/** New notes arrived since the panel was last open (for the dot on its button). */
export function hasFreshNotes(notes: LiveSummaryMessage | null, seenTs: number): boolean {
  return notes !== null && notes.ts > seenTs;
}

// ---- corner card (desktop) and answer timeout ----

/** The card lives in the bottom-right corner from this viewport width; below it the drawer is used. */
export const CARD_MIN_WIDTH = 1024;
export const CARD_MEDIA_QUERY = `(min-width: ${CARD_MIN_WIDTH}px)`;

/** Below this width the card has no room beside the captions and dock, so it starts as a pill (opening it floats it over the room). */
export const CARD_ROOM_WIDTH = 1280;
export const CARD_ROOM_QUERY = `(min-width: ${CARD_ROOM_WIDTH}px)`;

/** An answer that takes longer than this counts as failed on screen (the backend may never reply). */
export const ANSWER_TIMEOUT_MS = 15_000;
export const TIMEOUT_NOTICE = "Couldn't answer right now, try again";

export const ASSISTANT_MINIMISED_KEY = "assistantMinimised";

/** Reads whether the reader collapsed the card to a pill; expanded by default, storage may throw. */
export function loadMinimised(storage: Pick<Storage, "getItem"> | null | undefined): boolean {
  try {
    return storage?.getItem(ASSISTANT_MINIMISED_KEY) === "1";
  } catch {
    return false;
  }
}

/** The reader's saved choice, or null when they never made one (storage may throw). */
export function loadMinimisedChoice(storage: Pick<Storage, "getItem"> | null | undefined): boolean | null {
  try {
    const v = storage?.getItem(ASSISTANT_MINIMISED_KEY);
    return v === "1" ? true : v === "0" ? false : null;
  } catch {
    return null;
  }
}

/**
 * Where the card's top may sit: the viewport height left under the lowest camera tile or avatar that
 * shares its columns (bottoms are viewport y values), less the gap above and the margin below.
 * Never below minHeight, so the header and the question box always stay.
 */
export function cardMaxHeight(
  viewportHeight: number,
  obstacleBottoms: readonly number[],
  gap = 16,
  bottomMargin = 24,
  minHeight = 176,
): number | null {
  if (obstacleBottoms.length === 0) return null;
  const lowest = Math.max(...obstacleBottoms);
  return Math.max(minHeight, Math.floor(viewportHeight - lowest - gap - bottomMargin));
}

export function saveMinimised(storage: Pick<Storage, "setItem"> | null | undefined, minimised: boolean): void {
  try {
    storage?.setItem(ASSISTANT_MINIMISED_KEY, minimised ? "1" : "0");
  } catch {
    // Ignore: the choice still applies for this visit.
  }
}

/** When each unanswered question was first seen (ms); answered ones are dropped. Returns the same object when nothing changed. */
export function trackAsked(
  seen: Readonly<Record<string, number>>,
  questions: readonly AssistantQuestion[],
  nowMs: number,
): Record<string, number> {
  const next: Record<string, number> = {};
  let changed = false;
  for (const q of questions) {
    if (q.answer !== null) continue;
    next[q.id] = seen[q.id] ?? nowMs;
    if (seen[q.id] === undefined) changed = true;
  }
  if (!changed && Object.keys(next).length === Object.keys(seen).length) return seen;
  return next;
}

export type QuestionStatus = "answered" | "thinking" | "timeout";

export function questionStatus(
  q: AssistantQuestion,
  seen: Readonly<Record<string, number>>,
  nowMs: number,
): QuestionStatus {
  if (q.answer !== null) return "answered";
  const since = seen[q.id];
  return since !== undefined && nowMs - since >= ANSWER_TIMEOUT_MS ? "timeout" : "thinking";
}

/** Like waitingForAnswer, but a question that timed out no longer blocks asking again. */
export function stillThinking(
  questions: readonly AssistantQuestion[],
  seen: Readonly<Record<string, number>>,
  nowMs: number,
): boolean {
  return questions.some((q) => questionStatus(q, seen, nowMs) === "thinking");
}
