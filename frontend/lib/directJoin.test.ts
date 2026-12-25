import { describe, expect, it } from "vitest";
import { guestName, nextRoomId, parseDirectParams, pickLanguage } from "@/lib/directJoin";

describe("guestName", () => {
  it("makes a four digit suffix", () => {
    expect(guestName(0)).toBe("Guest 1000");
    expect(guestName(0.9999)).toBe("Guest 9999");
  });
});

describe("pickLanguage", () => {
  it("uses the first supported browser language", () => {
    expect(pickLanguage(["tr-TR", "en"])).toBe("tr");
    expect(pickLanguage(["ja", "FR-ca"])).toBe("fr");
  });
  it("falls back to English", () => {
    expect(pickLanguage(["ja", "zh-CN"])).toBe("en");
    expect(pickLanguage([])).toBe("en");
  });
});

describe("parseDirectParams", () => {
  it("reads name and lang", () => {
    expect(parseDirectParams("?name=Ayse&lang=TR")).toEqual({ name: "Ayse", lang: "tr" });
  });
  it("drops bad values", () => {
    expect(parseDirectParams("?name=%20&lang=xx")).toEqual({});
    expect(parseDirectParams("?name=" + "a".repeat(50)).name).toHaveLength(30);
  });
});

describe("nextRoomId", () => {
  it("adds and bumps a suffix within 40 chars", () => {
    expect(nextRoomId("team")).toBe("team-2");
    expect(nextRoomId("team-2")).toBe("team-3");
    expect(nextRoomId("a".repeat(40))).toHaveLength(40);
    expect(nextRoomId("a".repeat(40)).endsWith("-2")).toBe(true);
  });
});
