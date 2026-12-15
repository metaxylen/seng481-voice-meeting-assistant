import { describe, expect, it } from "vitest";
import { addCounts, allowTap, planFloaters, REACTION_EMOJIS, TAPS_PER_SECOND } from "@/lib/reactions";

describe("planFloaters", () => {
  it("floats one emoji per reaction for a small batch", () => {
    const plan = planFloaters({ "🔥": 2, "👏": 1 });
    expect(plan.floaters.sort()).toEqual(["👏", "🔥", "🔥"].sort());
    expect(plan.burst).toBeNull();
    expect(plan.total).toBe(3);
  });

  it("caps the floaters for a big batch but keeps every emoji that arrived", () => {
    const plan = planFloaters({ "👏": 60, "🔥": 15, "😮": 1 }, { maxFloaters: 10 });
    expect(plan.floaters.length).toBeLessThanOrEqual(10);
    expect(new Set(plan.floaters)).toEqual(new Set(["👏", "🔥", "😮"]));
    // The most used emoji floats the most.
    const claps = plan.floaters.filter((e) => e === "👏").length;
    expect(claps).toBeGreaterThan(plan.floaters.filter((e) => e === "🔥").length);
    expect(plan.total).toBe(76);
  });

  it("bursts for the most used emoji when many people react at once", () => {
    expect(planFloaters({ "👏": 30, "🔥": 3 }).burst).toEqual({ emoji: "👏", count: 30 });
    expect(planFloaters({ "👏": 5 }).burst).toBeNull();
  });

  it("ignores emojis outside the fixed list and bad counts", () => {
    const plan = planFloaters({ "💩": 5, "🔥": -2, "👏": Number.NaN, "😂": 1 });
    expect(plan.floaters).toEqual(["😂"]);
  });

  it("an empty batch plans nothing", () => {
    expect(planFloaters({})).toEqual({ floaters: [], burst: null, total: 0 });
  });
});

describe("allowTap", () => {
  it("allows five taps in a second, then refuses until the window slides", () => {
    let taps: number[] = [];
    const results: boolean[] = [];
    for (let i = 0; i < 7; i++) {
      const r = allowTap(taps, 1000 + i * 10);
      taps = r.taps;
      results.push(r.ok);
    }
    expect(results.filter(Boolean)).toHaveLength(TAPS_PER_SECOND);
    expect(allowTap(taps, 2100).ok).toBe(true);
  });
});

describe("addCounts", () => {
  it("adds up batches and skips unknown emojis", () => {
    const first = addCounts({}, { "🔥": 2 });
    expect(addCounts(first, { "🔥": 1, "👏": 4, x: 9 })).toEqual({ "🔥": 3, "👏": 4 });
  });
});

it("uses the same five emojis as the backend", () => {
  expect(REACTION_EMOJIS).toEqual(["👏", "😂", "😮", "❤️", "🔥"]);
});
