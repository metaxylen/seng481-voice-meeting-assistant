import { describe, expect, it } from "vitest";
import { FIT_STEPS, pickFit, readingLiveLabel } from "@/lib/stageFit";

describe("pickFit", () => {
  it("keeps full size when the caption fits", () => {
    expect(pickFit(() => true)).toBe(1);
  });
  it("takes the largest step that fits", () => {
    expect(pickFit((s) => s <= 0.84)).toBe(0.84);
  });
  it("falls back to the smallest step when nothing fits", () => {
    expect(pickFit(() => false)).toBe(FIT_STEPS[FIT_STEPS.length - 1]);
  });
});

describe("readingLiveLabel", () => {
  it("pluralises", () => {
    expect(readingLiveLabel(1)).toBe("1 person reading live");
    expect(readingLiveLabel(2)).toBe("2 people reading live");
    expect(readingLiveLabel(80)).toBe("80 people reading live");
  });
});
