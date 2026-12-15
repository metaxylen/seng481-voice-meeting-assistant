import { describe, expect, it } from "vitest";
import { deriveSpeakingIds, nextExpiryIn, noteHeard, SPEAKING_WINDOW_MS } from "@/lib/speakingFallback";

const people = [
  { participant_id: "p_1", name: "Serenay", language: "tr" },
  { participant_id: "p_2", name: "Doruk", language: "en" },
  { participant_id: "p_3", name: "Elif", language: "tr" },
];

describe("deriveSpeakingIds", () => {
  it("is empty when nobody spoke", () => {
    const ids = deriveSpeakingIds({
      selfId: "p_2",
      selfSpeaking: false,
      participants: people,
      lastHeardAt: new Map(),
      now: 10_000,
    });
    expect(ids.size).toBe(0);
  });

  it("marks you while your mic segment is active, and only then", () => {
    const base = { selfId: "p_2", participants: people, lastHeardAt: new Map(), now: 0 };
    expect([...deriveSpeakingIds({ ...base, selfSpeaking: true })]).toEqual(["p_2"]);
    expect(deriveSpeakingIds({ ...base, selfSpeaking: false }).has("p_2")).toBe(false);
  });

  it("marks others for two seconds after their latest caption", () => {
    const lastHeardAt = new Map([["Serenay", 5_000]]);
    const at = (now: number) =>
      deriveSpeakingIds({ selfId: "p_2", selfSpeaking: false, participants: people, lastHeardAt, now });
    expect(at(5_000).has("p_1")).toBe(true);
    expect(at(5_000 + SPEAKING_WINDOW_MS - 1).has("p_1")).toBe(true);
    expect(at(5_000 + SPEAKING_WINDOW_MS).has("p_1")).toBe(false);
  });

  it("ignores a caption heard from someone who already left, and your own name", () => {
    const lastHeardAt = new Map([
      ["Ghost", 1_000],
      ["Doruk", 1_000],
    ]);
    const ids = deriveSpeakingIds({
      selfId: "p_2",
      selfSpeaking: false,
      participants: people,
      lastHeardAt,
      now: 1_500,
    });
    expect(ids.size).toBe(0);
  });

  it("can mark several people at once", () => {
    const lastHeardAt = new Map([
      ["Serenay", 900],
      ["Elif", 1_000],
    ]);
    const ids = deriveSpeakingIds({
      selfId: "p_2",
      selfSpeaking: true,
      participants: people,
      lastHeardAt,
      now: 1_200,
    });
    expect([...ids].sort()).toEqual(["p_1", "p_2", "p_3"]);
  });
});

describe("noteHeard", () => {
  it("stamps other people's lines and skips your own", () => {
    const next = noteHeard(
      new Map(),
      [
        { speakerName: "Serenay", own: false },
        { speakerName: "Doruk", own: true },
      ],
      42,
    );
    expect([...next]).toEqual([["Serenay", 42]]);
  });

  it("returns the same map when nothing new came from others", () => {
    const prev = new Map([["Elif", 1]]);
    expect(noteHeard(prev, [{ speakerName: "Doruk", own: true }], 9)).toBe(prev);
    expect(noteHeard(prev, [], 9)).toBe(prev);
  });
});

describe("nextExpiryIn", () => {
  it("returns the time left of the soonest person still counted", () => {
    const heard = new Map([
      ["Serenay", 1_000],
      ["Elif", 1_800],
    ]);
    expect(nextExpiryIn(heard, 1_500)).toBe(1_500);
  });

  it("returns null once everyone expired", () => {
    expect(nextExpiryIn(new Map([["Serenay", 0]]), 10_000)).toBeNull();
    expect(nextExpiryIn(new Map(), 0)).toBeNull();
  });
});
