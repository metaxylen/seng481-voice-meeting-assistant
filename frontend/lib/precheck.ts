import { friendlyError } from "@/lib/errorMessages";
import type { ParticipantInfo, Timings } from "@/lib/protocol";

/**
 * The pure parts of the ready screen (pre-join check). Three steps light up in order while a
 * test sentence goes through the real pipeline: we hear you, we wrote it, we translated it.
 * No React, no sockets: the screen feeds events in and draws the state.
 */
export type StepStatus = "idle" | "active" | "done" | "error";

export type PrecheckState = {
  hear: StepStatus;
  write: StepStatus;
  translate: StepStatus;
  text: string | null;
  translation: string | null;
  targetLanguage: string | null;
  timings: Timings | null;
  /** Server error code (or "no_connection") when a step failed, else null. */
  problem: string | null;
};

export const initialPrecheck: PrecheckState = {
  hear: "idle",
  write: "idle",
  translate: "idle",
  text: null,
  translation: null,
  targetLanguage: null,
  timings: null,
  problem: null,
};

export type PrecheckEvent =
  /** The segmenter heard speech: step 1 lights, and a finished test starts over. */
  | { type: "speech" }
  /** The finished sentence went to the server: step 2 waits for the words. */
  | { type: "sent" }
  /** The words came back: step 2 is done, step 3 is being made. */
  | { type: "written"; text: string; timings: Timings }
  /** The translation is shown. */
  | { type: "translated"; targetLanguage: string; translation: string | null }
  | { type: "failed"; code: string }
  | { type: "reset" };

export function precheckReducer(state: PrecheckState, event: PrecheckEvent): PrecheckState {
  switch (event.type) {
    case "speech":
      // A second sentence after a finished check is a new check; a pause inside one is not.
      if (state.write === "done" && state.translate === "done") {
        return { ...initialPrecheck, hear: "done" };
      }
      if (state.problem) return { ...initialPrecheck, hear: "done" };
      return { ...state, hear: "done" };
    case "sent":
      return { ...state, hear: "done", write: "active", translate: "idle", problem: null };
    case "written":
      return {
        ...state,
        write: "done",
        translate: "active",
        text: event.text,
        timings: event.timings,
        problem: null,
      };
    case "translated":
      return {
        ...state,
        translate: event.translation ? "done" : "error",
        translation: event.translation,
        targetLanguage: event.targetLanguage,
        problem: event.translation ? null : "translation_failed",
      };
    case "failed":
      // Whichever step was waiting is the one that failed.
      return state.write === "done"
        ? { ...state, translate: "error", problem: event.code }
        : { ...state, hear: "done", write: "error", translate: "idle", problem: event.code };
    case "reset":
      return initialPrecheck;
  }
}

/** True when all three steps lit: the whole product works for this person. */
export function precheckPassed(state: PrecheckState): boolean {
  return state.hear === "done" && state.write === "done" && state.translate === "done";
}

const PARTNER_LANGUAGE: Record<string, string> = { tr: "en", en: "tr", de: "en" };

/**
 * The language to show the sentence in: what the first other person in the room reads, so the
 * check shows exactly what they would see; with nobody else here, a fixed partner language.
 */
export function pickTargetLanguage(own: string, others: { language: string }[]): string {
  const theirs = others.find((p) => p.language !== own);
  if (theirs) return theirs.language;
  return PARTNER_LANGUAGE[own] ?? (own === "en" ? "tr" : "en");
}

const SENTENCES: Record<string, string> = {
  tr: "Merhaba, toplantıya hazırım.",
  en: "Hello, I'm ready for the meeting.",
  de: "Hallo, ich bin bereit für das Meeting.",
};

/** A short sentence to read out for the check, in the person's own language. */
export function suggestedSentence(language: string): string {
  return SENTENCES[language] ?? SENTENCES.en;
}

/** True when someone in the room already uses this name (the server compares case-insensitively). */
export function nameInUse(name: string, people: Pick<ParticipantInfo, "name">[]): boolean {
  const wanted = name.trim().toLowerCase();
  return people.some((p) => p.name.trim().toLowerCase() === wanted);
}

/** One honest sentence for a failed step, with what to do next. */
export function precheckProblem(code: string): string {
  switch (code) {
    case "no_speech":
      return "We did not catch any words. Say a full sentence, a little closer to the microphone.";
    case "audio_empty":
    case "audio_too_large":
      return "That recording did not work. Say one short sentence and pause.";
    case "stt_failed":
      return "The speech model had a problem with that sentence. Try again.";
    case "translation_failed":
      return "We wrote your words but could not translate them. Try again.";
    case "unsupported_language":
      return "This server is not set up for that language.";
    case "test_busy":
    case "test_limit":
    case "test_after_join":
      return friendlyError(code);
    case "no_connection":
      return "We cannot reach the server. You can still join once it is back.";
    default:
      return "Something went wrong with the check. Try again.";
  }
}

/** What to tell the person when the browser refused the microphone, by the error's name. */
export function micFailureMessage(failure: string | null): { title: string; help: string } {
  switch (failure) {
    case "NotFoundError":
    case "OverconstrainedError":
      return {
        title: "No microphone found",
        help: "Plug in or switch on a microphone, then press Try again. You can still join and read the meeting.",
      };
    case "NotReadableError":
    case "AbortError":
      return {
        title: "The microphone is busy",
        help: "Another app is using it. Close that app, then press Try again.",
      };
    default:
      return {
        title: "Microphone blocked",
        help: "Click the lock icon in the address bar, set Microphone to Allow, then press Try again. You can still join and read the meeting.",
      };
  }
}

/** How many people the backend lets into one room (`max_participants` in backend/app/config.py). */
export const ROOM_CAPACITY = 6;

/** True when the room has no seat left, from the people the peek endpoint lists. */
export function roomIsFull(people: readonly { name: string }[]): boolean {
  return people.length >= ROOM_CAPACITY;
}
