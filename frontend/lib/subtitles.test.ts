import { describe, expect, it } from "vitest";
import { formatTime } from "@/lib/subtitles";

describe("formatTime", () => {
  it("formats a unix timestamp as HH:MM:SS", () => {
    const ts = new Date(2026, 0, 1, 14, 2, 11).getTime() / 1000;
    expect(formatTime(ts)).toBe("14:02:11");
  });

  it("pads single digits", () => {
    const ts = new Date(2026, 0, 1, 3, 4, 5).getTime() / 1000;
    expect(formatTime(ts)).toBe("03:04:05");
  });
});
