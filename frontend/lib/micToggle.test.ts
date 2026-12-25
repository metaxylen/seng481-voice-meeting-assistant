import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Rule (the team lead's, 2026-12-15): the microphone is a toggle. One tap turns it on, speech is cut
// into sentences at each pause, a second tap turns it off. It is never hold-to-talk.
const root = path.resolve(__dirname, "..");
const source = (file: string) => readFileSync(path.join(root, file), "utf8");

describe("microphone is a toggle, not hold-to-talk", () => {
  const control = source("components/MicControl.tsx");
  const hook = source("lib/useHandsFreeMic.ts");

  it("the button toggles on click and has a pressed state", () => {
    expect(control).toContain("onClick={toggle}");
    expect(control).toContain("aria-pressed={on}");
  });

  it("no press-and-release handler starts or stops the microphone", () => {
    for (const text of [control, hook]) {
      expect(text).not.toMatch(/onPointerDown|onPointerUp|onMouseDown|onMouseUp|onTouchStart|onTouchEnd/);
      expect(text).not.toMatch(/addEventListener\(\s*["'](keyup|pointerup|mouseup|touchend)["']/);
    }
  });

  it("Space is a one-shot toggle on keydown, repeats are ignored, and there is no keyup handler", () => {
    expect(control).toMatch(/e\.repeat/);
    expect(control).toContain('"keydown"');
    expect(control).not.toContain('"keyup"');
  });

  it("the status text asks for a tap, never a hold", () => {
    expect(control).toContain("Tap to start listening");
    expect(`${control}\n${hook}`).not.toMatch(/hold to|press and hold|release to/i);
  });

  it("sentences are cut by silence in the segmenter, not by releasing a button", () => {
    const segmenter = source("lib/segmenter.ts");
    expect(segmenter).toContain('reason: "silence"');
    expect(hook).toContain("createSegmenter");
  });
});
