import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DOCK_SIZES,
  PHONE_DOCK_CONTROLS,
  dockAvailableWidth,
  dockTier,
  phoneDockFits,
  phoneDockWidth,
} from "./dockFit";

const read = (path: string) => readFileSync(join(__dirname, "..", path), "utf-8");
const px = (rem: string) => Math.round(parseFloat(rem) * 16);

/** The width/height of `.dock-btn` inside the first media block that matches `query`. */
function dockButtonSize(css: string, query: string): number {
  const block = css.match(new RegExp(`@media \\(${query}\\) \\{\\s*\\.dock-btn \\{([^}]*)\\}`));
  expect(block, `.dock-btn rule in @media (${query})`).not.toBeNull();
  const width = block![1].match(/width:\s*([\d.]+)rem/)![1];
  const height = block![1].match(/height:\s*([\d.]+)rem/)![1];
  expect(width).toBe(height);
  return px(width);
}

describe("phone dock fit (U-9)", () => {
  it("fits inside the screen at every phone width from 320 to 639 px", () => {
    for (let width = 320; width < 640; width += 1) {
      expect(phoneDockFits(width), `width ${width}`).toBe(true);
    }
  });

  it("keeps the numbers at the known widths", () => {
    expect(phoneDockWidth(320)).toBe(290);
    expect(phoneDockWidth(390)).toBe(322);
    expect(dockAvailableWidth(320)).toBe(296);
    expect(phoneDockWidth(1440)).toBeNull();
  });

  it("would not fit with Caption size and Show original back in the row", () => {
    const { button, mic, end } = DOCK_SIZES[dockTier(320) as "compact"];
    const eightControls = 6 * button + mic + end + 7 * 4 + 14; // old row plus camera
    expect(eightControls).toBeGreaterThan(dockAvailableWidth(320));
  });

  it("has six controls and More replaces the two moved ones", () => {
    expect(PHONE_DOCK_CONTROLS).toEqual(["transcript", "mic", "camera", "assistant", "more", "end"]);
  });

  it("matches the sizes in cinema.css and the microphone", () => {
    const css = read("app/cinema.css").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(dockButtonSize(css, "max-width: 480px")).toBe(DOCK_SIZES.phone.button);
    expect(dockButtonSize(css, "max-width: 360px")).toBe(DOCK_SIZES.compact.button);
    const mic = read("components/MicControl.tsx");
    expect(mic).toContain(`max-[481px]:size-[${DOCK_SIZES.phone.mic / 16}rem]`);
    expect(mic).toContain(`max-[361px]:size-${DOCK_SIZES.compact.mic / 4}`);
    const dock = read("components/cinema/ControlDock.tsx");
    expect(dock).toContain("max-[481px]:size-10"); // end button, 40 px (Tailwind max-[N] means width < N)
    expect(DOCK_SIZES.phone.end).toBe(40);
    expect(dock).toContain("gap-1 sm:grid");
    expect(dock).toContain("px-1.5 py-1.5");
  });

  it("hides the moved controls on phones with plain classes, not Tailwind hide utilities", () => {
    const css = read("app/cinema.css");
    expect(css).toMatch(/@media \(max-width: 639\.98px\) \{\s*\.dock-btn-desktop \{\s*display: none;/);
    expect(css).toMatch(/@media \(min-width: 640px\) \{\s*\.dock-btn-phone \{\s*display: none;/);
    const dock = read("components/cinema/ControlDock.tsx");
    expect(dock).not.toMatch(/className="[^"]*\b(max-sm:hidden|sm:flex|hidden)\b[^"]*dock-btn/);
    expect(dock.match(/dock-btn-desktop/g)!.length).toBeGreaterThanOrEqual(4);
  });
});
