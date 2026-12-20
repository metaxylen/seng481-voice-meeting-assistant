import { describe, expect, it } from "vitest";
import {
  initialPrecheck,
  micFailureMessage,
  nameInUse,
  pickTargetLanguage,
  precheckPassed,
  precheckProblem,
  precheckReducer,
  suggestedSentence,
  type PrecheckEvent,
  type PrecheckState,
} from "@/lib/precheck";

const timings = { stt: 900, translate: 300, total: 1200 };
const run = (events: PrecheckEvent[], from: PrecheckState = initialPrecheck) =>
  events.reduce(precheckReducer, from);

describe("precheckReducer", () => {
  it("lights the steps in order", () => {
    let s = run([{ type: "speech" }]);
    expect([s.hear, s.write, s.translate]).toEqual(["done", "idle", "idle"]);
    s = run([{ type: "sent" }], s);
    expect([s.hear, s.write, s.translate]).toEqual(["done", "active", "idle"]);
    s = run([{ type: "written", text: "Merhaba", timings }], s);
    expect([s.write, s.translate, s.text]).toEqual(["done", "active", "Merhaba"]);
    s = run([{ type: "translated", targetLanguage: "en", translation: "Hello" }], s);
    expect([s.translate, s.translation, s.targetLanguage]).toEqual(["done", "Hello", "en"]);
    expect(precheckPassed(s)).toBe(true);
  });

  it("starts over when a new sentence is spoken after a finished check", () => {
    const done = run([
      { type: "speech" },
      { type: "sent" },
      { type: "written", text: "Merhaba", timings },
      { type: "translated", targetLanguage: "en", translation: "Hello" },
    ]);
    const again = precheckReducer(done, { type: "speech" });
    expect(again).toEqual({ ...initialPrecheck, hear: "done" });
  });

  it("keeps the result while a sentence is still in flight", () => {
    const waiting = run([{ type: "speech" }, { type: "sent" }]);
    expect(precheckReducer(waiting, { type: "speech" }).write).toBe("active");
  });

  it("fails the step that was waiting: the words, or the translation", () => {
    const noWords = run([{ type: "speech" }, { type: "sent" }, { type: "failed", code: "no_speech" }]);
    expect([noWords.hear, noWords.write, noWords.problem]).toEqual(["done", "error", "no_speech"]);
    const noTranslation = run([
      { type: "speech" },
      { type: "sent" },
      { type: "written", text: "Merhaba", timings },
      { type: "failed", code: "translation_failed" },
    ]);
    expect([noTranslation.write, noTranslation.translate]).toEqual(["done", "error"]);
    expect(precheckPassed(noTranslation)).toBe(false);
  });

  it("clears an error when the next sentence starts", () => {
    const failed = run([{ type: "speech" }, { type: "sent" }, { type: "failed", code: "no_speech" }]);
    expect(precheckReducer(failed, { type: "speech" })).toEqual({ ...initialPrecheck, hear: "done" });
  });

  it("an empty translation is an error, not a green tick", () => {
    const s = run([
      { type: "speech" },
      { type: "sent" },
      { type: "written", text: "Merhaba", timings },
      { type: "translated", targetLanguage: "en", translation: null },
    ]);
    expect(s.translate).toBe("error");
  });

  it("reset clears everything", () => {
    expect(run([{ type: "speech" }, { type: "reset" }])).toEqual(initialPrecheck);
  });
});

describe("pickTargetLanguage", () => {
  it("uses what the first other person in the room reads", () => {
    expect(pickTargetLanguage("tr", [{ language: "tr" }, { language: "de" }])).toBe("de");
  });
  it("falls back to a partner language when nobody else is here", () => {
    expect(pickTargetLanguage("tr", [])).toBe("en");
    expect(pickTargetLanguage("en", [])).toBe("tr");
    expect(pickTargetLanguage("de", [])).toBe("en");
  });
  it("never returns the speaker's own language", () => {
    expect(pickTargetLanguage("en", [{ language: "en" }])).toBe("tr");
  });
});

describe("helpers", () => {
  it("nameInUse ignores case and spaces", () => {
    expect(nameInUse(" serenay ", [{ name: "Serenay" }])).toBe(true);
    expect(nameInUse("Doruk", [{ name: "Serenay" }])).toBe(false);
  });
  it("has a sentence for every language and a fallback", () => {
    expect(suggestedSentence("tr")).toMatch(/toplantı/);
    expect(suggestedSentence("xx")).toBe(suggestedSentence("en"));
  });
  it("explains every known problem and falls back for unknown ones", () => {
    for (const code of ["no_speech", "stt_failed", "translation_failed", "no_connection", "test_busy", "test_limit"]) {
      expect(precheckProblem(code).length).toBeGreaterThan(20);
    }
    expect(precheckProblem("???")).toMatch(/Something went wrong/);
  });
  it("tells a blocked microphone from a missing or busy one", () => {
    expect(micFailureMessage("NotAllowedError").title).toBe("Microphone blocked");
    expect(micFailureMessage(null).title).toBe("Microphone blocked");
    expect(micFailureMessage("NotFoundError").title).toBe("No microphone found");
    expect(micFailureMessage("NotReadableError").title).toBe("The microphone is busy");
  });
});

describe("roomIsFull", () => {
  it("is full at the backend limit", async () => {
    const { roomIsFull, ROOM_CAPACITY } = await import("@/lib/precheck");
    const people = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `p${i}` }));
    expect(roomIsFull(people(ROOM_CAPACITY - 1))).toBe(false);
    expect(roomIsFull(people(ROOM_CAPACITY))).toBe(true);
  });
});
