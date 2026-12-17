import { describe, expect, it } from "vitest";
import { formatElapsed } from "./meetingTimer";

describe("formatElapsed", () => {
  it("formats zero and sub-minute seconds", () => {
    expect(formatElapsed(0)).toBe("00:00");
    expect(formatElapsed(7)).toBe("00:07");
  });

  it("formats minutes and seconds with padding", () => {
    expect(formatElapsed(65)).toBe("01:05");
    expect(formatElapsed(3599)).toBe("59:59");
  });

  it("includes hours when 3600s or more", () => {
    expect(formatElapsed(3600)).toBe("1:00:00");
    expect(formatElapsed(3661)).toBe("1:01:01");
  });

  it("clamps negative values to zero", () => {
    expect(formatElapsed(-5)).toBe("00:00");
  });
});
