import { describe, expect, it } from "vitest";
import {
  CAPTION_SIZE_KEY,
  captionScale,
  captionTextClass,
  loadCaptionSize,
  parseCaptionSize,
  saveCaptionSize,
} from "@/lib/captionSize";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    data,
  };
}

describe("parseCaptionSize", () => {
  it("accepts the three sizes", () => {
    expect(parseCaptionSize("small")).toBe("small");
    expect(parseCaptionSize("medium")).toBe("medium");
    expect(parseCaptionSize("large")).toBe("large");
  });

  it("falls back to medium for anything else", () => {
    expect(parseCaptionSize(null)).toBe("medium");
    expect(parseCaptionSize("huge")).toBe("medium");
    expect(parseCaptionSize(3)).toBe("medium");
  });
});

describe("loadCaptionSize and saveCaptionSize", () => {
  it("round-trips a saved size", () => {
    const storage = memoryStorage();
    saveCaptionSize(storage, "large");
    expect(storage.data.get(CAPTION_SIZE_KEY)).toBe("large");
    expect(loadCaptionSize(storage)).toBe("large");
  });

  it("returns medium when nothing or something unknown is saved", () => {
    expect(loadCaptionSize(memoryStorage())).toBe("medium");
    expect(loadCaptionSize(memoryStorage({ [CAPTION_SIZE_KEY]: "tiny" }))).toBe("medium");
    expect(loadCaptionSize(undefined)).toBe("medium");
  });

  it("does not throw when storage is blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadCaptionSize(blocked)).toBe("medium");
    expect(() => saveCaptionSize(blocked, "small")).not.toThrow();
  });
});

describe("captionTextClass", () => {
  it("keeps the original look for medium", () => {
    expect(captionTextClass("medium", true)).toContain("sm:text-[2.75rem]");
    expect(captionTextClass("medium", false)).toContain("sm:text-[1.625rem]");
  });

  it("makes large bigger and small smaller than medium", () => {
    expect(captionTextClass("large", true)).toContain("sm:text-[3.25rem]");
    expect(captionTextClass("small", true)).toContain("sm:text-[2rem]");
    expect(captionTextClass("large", false)).not.toBe(captionTextClass("medium", false));
    expect(captionTextClass("small", false)).not.toBe(captionTextClass("medium", false));
  });
});

describe("captionScale", () => {
  it("is 1 for medium, smaller for small and larger for large", () => {
    expect(captionScale("medium")).toBe(1);
    expect(captionScale("small")).toBeLessThan(1);
    expect(captionScale("large")).toBeGreaterThan(1);
  });
});
