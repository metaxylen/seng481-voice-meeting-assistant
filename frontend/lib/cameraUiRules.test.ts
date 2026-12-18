import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(__dirname, "..", path), "utf-8");

describe("camera UI source rules (T-50)", () => {
  it("video tiles carry playsInline and muted", () => {
    const tile = read("components/cinema/VideoTile.tsx");
    expect(tile).toContain("playsInline");
    expect(tile).toContain("muted");
  });

  it("camera.css has a reduced-motion block and every selector sits under .cinema", () => {
    const css = read("app/camera.css").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).toContain("prefers-reduced-motion");
    const selectors = [...css.matchAll(/(^|[{}])\s*([^{}@\s][^{}]*?)\s*\{/g)].map((m) => m[2].trim());
    expect(selectors.length).toBeGreaterThan(0);
    for (const group of selectors) {
      if (/^(from|to|\d+%)$/.test(group)) continue; // keyframe steps
      for (const selector of group.split(",")) expect(selector.trim()).toMatch(/^\.cinema\b/);
    }
  });

  it("the room imports the camera only through the provider", () => {
    const room = read("components/RoomScreen.tsx");
    expect(room).not.toContain("fakeCameraMesh");
    expect(room).toContain("@/lib/rtc/cameraProvider");
  });
});
