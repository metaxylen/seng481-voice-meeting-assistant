import { describe, expect, it } from "vitest";
import {
  addAnswer,
  addQuestion,
  assistantNotice,
  cleanQuestion,
  hasFreshNotes,
  initialAssistantState,
  MAX_QUESTION_CHARS,
  OFF_NOTICE,
  ownerLabel,
  presetQuestions,
  updatedAgo,
  WAITING_NOTICE,
  waitingForAnswer,
} from "@/lib/assistant";
import { buildAskMessage, parseServerMessage, type LiveSummaryMessage } from "@/lib/protocol";
import { initialRoomState, roomReducer } from "@/lib/roomState";

const notes: LiveSummaryMessage = {
  type: "live_summary",
  language: "en",
  text: "The team set the budget.",
  decisions: ["Budget stays at 500 euros"],
  action_items: [{ owner: "Serenay", task: "Prepare the slides", due: "Friday" }],
  ts: 1765000000,
};

describe("cleanQuestion", () => {
  it("trims and folds spaces", () => {
    expect(cleanQuestion("  what   did we\ndecide? ")).toBe("what did we decide?");
  });
  it("refuses empty and too long questions", () => {
    expect(cleanQuestion("   ")).toBeNull();
    expect(cleanQuestion("x".repeat(MAX_QUESTION_CHARS + 1))).toBeNull();
    expect(cleanQuestion("x".repeat(MAX_QUESTION_CHARS))).not.toBeNull();
  });
});

describe("questions and answers", () => {
  it("keeps a question open until its answer arrives", () => {
    let state = addQuestion(initialAssistantState, "q1", "Catch me up");
    expect(waitingForAnswer(state)).toBe(true);
    state = addAnswer(state, { type: "answer", question_id: "q1", language: "en", text: "Budget agreed." });
    expect(state.questions).toEqual([{ id: "q1", question: "Catch me up", answer: "Budget agreed." }]);
    expect(waitingForAnswer(state)).toBe(false);
  });
  it("ignores an answer to an unknown question", () => {
    const state = addQuestion(initialAssistantState, "q1", "Catch me up");
    expect(addAnswer(state, { type: "answer", question_id: "zz", language: "en", text: "x" })).toBe(state);
  });
});

describe("labels", () => {
  it("names the owner, you, or nobody", () => {
    expect(ownerLabel({ owner: "Serenay", task: "t", due: null })).toBe("Serenay");
    expect(ownerLabel({ owner: "zerda", task: "t", due: null }, "Zerda")).toBe("You");
    expect(ownerLabel({ owner: null, task: "t", due: null })).toBe("No owner yet");
    expect(ownerLabel({ owner: "  ", task: "t", due: null })).toBe("No owner yet");
  });
  it("says how old the notes are", () => {
    expect(updatedAgo(1000, 1_003_000)).toBe("just now");
    expect(updatedAgo(1000, 1_040_000)).toBe("40 s ago");
    expect(updatedAgo(1000, 1_190_000)).toBe("3 min ago");
    expect(updatedAgo(1000, 990_000)).toBe("just now"); // clocks a little apart
  });
  it("puts your name into the preset question", () => {
    expect(presetQuestions("Zerda")).toContain("Was my name (Zerda) mentioned?");
    expect(presetQuestions()).toContain("Was my name mentioned?");
  });
});

describe("assistantNotice", () => {
  it("explains a missing key, waits for notes, then gets out of the way", () => {
    expect(assistantNotice({ ...initialAssistantState, available: false })).toBe(OFF_NOTICE);
    expect(assistantNotice({ ...initialAssistantState, available: true })).toBe(WAITING_NOTICE);
    expect(assistantNotice({ ...initialAssistantState, available: true, notes })).toBeNull();
  });
});

describe("hasFreshNotes", () => {
  it("is true only for notes newer than the last look", () => {
    expect(hasFreshNotes(null, 0)).toBe(false);
    expect(hasFreshNotes(notes, 0)).toBe(true);
    expect(hasFreshNotes(notes, notes.ts)).toBe(false);
  });
});

describe("room state and wire format", () => {
  it("parses live_summary and answer, and rejects broken ones", () => {
    expect(parseServerMessage(JSON.stringify(notes))).toEqual(notes);
    const answer = { type: "answer", question_id: "q1", language: "en", text: "Yes." };
    expect(parseServerMessage(JSON.stringify(answer))).toEqual(answer);
    const badItem = { ...notes, action_items: [{ owner: 3, task: "x", due: null }] };
    expect(parseServerMessage(JSON.stringify(badItem))).toBeNull();
    expect(parseServerMessage(JSON.stringify({ ...answer, question_id: undefined }))).toBeNull();
  });

  it("builds the ask message", () => {
    expect(JSON.parse(buildAskMessage("q1", "Catch me up"))).toEqual({
      type: "ask",
      question_id: "q1",
      question: "Catch me up",
    });
  });

  it("follows joined, notes, a question and its answer", () => {
    let s = roomReducer(initialRoomState, {
      type: "server",
      msg: { type: "joined", participant_id: "p_1", room_id: "r", participants: [], assistant: true },
    });
    expect(s.assistant.available).toBe(true);
    s = roomReducer(s, { type: "server", msg: notes });
    expect(s.assistant.notes).toEqual(notes);
    s = roomReducer(s, { type: "ask", questionId: "q1", question: "Catch me up" });
    s = roomReducer(s, { type: "server", msg: { type: "answer", question_id: "q1", language: "en", text: "Done." } });
    expect(s.assistant.questions).toEqual([{ id: "q1", question: "Catch me up", answer: "Done." }]);
  });

  it("treats an older backend without the flag as no assistant", () => {
    const s = roomReducer(initialRoomState, {
      type: "server",
      msg: { type: "joined", participant_id: "p_1", room_id: "r", participants: [] },
    });
    expect(assistantNotice(s.assistant)).toBe(OFF_NOTICE);
  });
});

import {
  ANSWER_TIMEOUT_MS,
  ASSISTANT_MINIMISED_KEY,
  cardMaxHeight,
  loadMinimised,
  loadMinimisedChoice,
  questionStatus,
  saveMinimised,
  stillThinking,
  trackAsked,
} from "@/lib/assistant";

describe("minimised card state", () => {
  function fakeStorage(initial: Record<string, string> = {}) {
    const data = { ...initial };
    return {
      data,
      getItem: (k: string) => data[k] ?? null,
      setItem: (k: string, v: string) => {
        data[k] = v;
      },
    };
  }
  it("is expanded by default and remembers the choice", () => {
    const s = fakeStorage();
    expect(loadMinimised(s)).toBe(false);
    saveMinimised(s, true);
    expect(s.data[ASSISTANT_MINIMISED_KEY]).toBe("1");
    expect(loadMinimised(s)).toBe(true);
    saveMinimised(s, false);
    expect(loadMinimised(s)).toBe(false);
  });
  it("survives missing or throwing storage", () => {
    expect(loadMinimised(null)).toBe(false);
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadMinimised(broken)).toBe(false);
    expect(() => saveMinimised(broken, true)).not.toThrow();
  });
});

describe("card placement", () => {
  it("tells a saved choice from none", () => {
    const store = (v: string | null) => ({ getItem: () => v });
    expect(loadMinimisedChoice(store(null))).toBeNull();
    expect(loadMinimisedChoice(store("1"))).toBe(true);
    expect(loadMinimisedChoice(store("0"))).toBe(false);
    expect(loadMinimisedChoice(null)).toBeNull();
    expect(loadMinimisedChoice({ getItem: () => { throw new Error("blocked"); } })).toBeNull();
  });
  it("keeps the card below the lowest tile, but never shorter than its header and question box", () => {
    expect(cardMaxHeight(900, [])).toBeNull();
    expect(cardMaxHeight(900, [300, 612])).toBe(900 - 612 - 16 - 24);
    expect(cardMaxHeight(600, [590])).toBe(176);
  });
});

describe("answer timeout", () => {
  const pending = { id: "q1", question: "Catch me up", answer: null };
  it("tracks first sight of unanswered questions only", () => {
    const seen = trackAsked({}, [pending], 1000);
    expect(seen).toEqual({ q1: 1000 });
    expect(trackAsked(seen, [pending], 5000)).toBe(seen);
    expect(trackAsked(seen, [{ ...pending, answer: "Done." }], 6000)).toEqual({});
  });
  it("turns thinking into timeout after 15 s and frees the box", () => {
    const seen = { q1: 1000 };
    expect(questionStatus(pending, seen, 1000 + ANSWER_TIMEOUT_MS - 1)).toBe("thinking");
    expect(questionStatus(pending, seen, 1000 + ANSWER_TIMEOUT_MS)).toBe("timeout");
    expect(stillThinking([pending], seen, 2000)).toBe(true);
    expect(stillThinking([pending], seen, 1000 + ANSWER_TIMEOUT_MS)).toBe(false);
  });
  it("a late answer still shows as answered", () => {
    expect(questionStatus({ ...pending, answer: "Late." }, { q1: 0 }, 99999)).toBe("answered");
  });
});
