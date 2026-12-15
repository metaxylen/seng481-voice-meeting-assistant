import { describe, expect, it } from "vitest";
import { captionAuthorIds, fallbackSpeakingIds, nextSpeakingExpiry, SPEAKING_WINDOW_MS } from "@/lib/speaking";

const people = [
  { participant_id: "p_1", name: "Serenay", language: "tr" },
  { participant_id: "p_2", name: "Doruk", language: "en" },
  { participant_id: "p_3", name: "Elif", language: "tr" },
];

describe("fallbackSpeakingIds", () => {
  it("is empty when nobody spoke", () => {
    const ids = fallbackSpeakingIds({ nowMs: 10_000, selfId: "p_2", selfSpeaking: false, lastCaptionAt: new Map() });
    expect(ids.size).toBe(0);
  });

  it("counts you only while your mic hears speech", () => {
    const base = { nowMs: 10_000, selfId: "p_2", lastCaptionAt: new Map<string, number>() };
    expect(fallbackSpeakingIds({ ...base, selfSpeaking: true }).has("p_2")).toBe(true);
    expect(fallbackSpeakingIds({ ...base, selfSpeaking: false }).has("p_2")).toBe(false);
  });

  it("does not use your own captions for you", () => {
    const ids = fallbackSpeakingIds({
      nowMs: 10_500,
      selfId: "p_2",
      selfSpeaking: false,
      lastCaptionAt: new Map([["p_2", 10_000]]),
    });
    expect(ids.has("p_2")).toBe(false);
  });

  it("keeps others speaking for 2 s after their latest caption", () => {
    const lastCaptionAt = new Map([["p_1", 10_000]]);
    const at = (nowMs: number) => fallbackSpeakingIds({ nowMs, selfId: "p_2", selfSpeaking: false, lastCaptionAt });
    expect(at(10_000).has("p_1")).toBe(true);
    expect(at(11_999).has("p_1")).toBe(true);
    expect(at(10_000 + SPEAKING_WINDOW_MS).has("p_1")).toBe(false);
  });

  it("can hold several people at once and honours a custom window", () => {
    const lastCaptionAt = new Map([
      ["p_1", 10_000],
      ["p_3", 10_400],
    ]);
    const ids = fallbackSpeakingIds({ nowMs: 10_500, selfId: "p_2", selfSpeaking: true, lastCaptionAt });
    expect([...ids].sort()).toEqual(["p_1", "p_2", "p_3"]);
    const short = fallbackSpeakingIds({ nowMs: 10_500, selfId: "p_2", selfSpeaking: false, lastCaptionAt, windowMs: 300 });
    expect([...short]).toEqual(["p_3"]);
  });

  it("ignores a caption time in the future (clock changed)", () => {
    const ids = fallbackSpeakingIds({
      nowMs: 5_000,
      selfId: null,
      selfSpeaking: true,
      lastCaptionAt: new Map([["p_1", 9_000]]),
    });
    expect(ids.size).toBe(0);
  });
});

describe("nextSpeakingExpiry", () => {
  it("is null when nobody is speaking", () => {
    expect(nextSpeakingExpiry(new Map(), 1000)).toBeNull();
    expect(nextSpeakingExpiry(new Map([["p_1", 0]]), 5000)).toBeNull();
  });

  it("returns the time until the earliest person stops, plus a millisecond", () => {
    const heard = new Map([
      ["p_1", 10_000],
      ["p_3", 10_800],
    ]);
    expect(nextSpeakingExpiry(heard, 10_500)).toBe(1501);
  });
});

describe("captionAuthorIds", () => {
  it("maps speaker names to ids and skips your own lines and strangers", () => {
    const ids = captionAuthorIds(
      [
        { speakerName: "Serenay", own: false },
        { speakerName: "Doruk", own: true },
        { speakerName: "Nobody", own: false },
        { speakerName: "Serenay", own: false },
        { speakerName: "Elif", own: false },
      ],
      people,
    );
    expect(ids).toEqual(["p_1", "p_3"]);
  });
});
