import { describe, expect, it } from "vitest";
import { CAMERA_VIDEO_CONSTRAINTS, videoBitrateForPeers } from "@/lib/rtc/cameraQuality";

describe("videoBitrateForPeers", () => {
  it("gives one or two links 1.5 to 2.5 Mbps", () => {
    expect(videoBitrateForPeers(0)).toBe(2_500_000);
    expect(videoBitrateForPeers(1)).toBe(2_500_000);
    expect(videoBitrateForPeers(2)).toBe(2_000_000);
  });

  it("gives three or more links less each, never below 0.5 Mbps", () => {
    expect(videoBitrateForPeers(3)).toBe(1_200_000);
    expect(videoBitrateForPeers(4)).toBe(900_000);
    expect(videoBitrateForPeers(10)).toBe(900_000);
  });

  it("never rises when a link is added", () => {
    for (let n = 1; n < 6; n++) expect(videoBitrateForPeers(n + 1)).toBeLessThanOrEqual(videoBitrateForPeers(n));
  });
});

describe("CAMERA_VIDEO_CONSTRAINTS", () => {
  it("only uses ideal values, so a camera is never rejected for its mode", () => {
    for (const key of ["width", "height", "frameRate"] as const) {
      const value = CAMERA_VIDEO_CONSTRAINTS[key] as Record<string, unknown>;
      expect(Object.keys(value)).toEqual(["ideal"]);
    }
  });
});
