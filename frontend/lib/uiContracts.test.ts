import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The components have no DOM test setup, so these read the source for three review findings
// that are one-line regressions waiting to happen.
const read = (file: string) => readFileSync(path.resolve(__dirname, "..", file), "utf8");

describe("UI contracts", () => {
  it("keeps the stage QR at least 200 px so a phone can scan it from a small screen", () => {
    const css = read("app/stage.css");
    expect(css).toMatch(/\.stage \.join-qr \{\s*width: max\(calc\(210 \* var\(--px\)\), 200px\) !important;/);
  });

  it("names the assistant dock button after its visible label (WCAG 2.5.3)", () => {
    const dock = read("components/cinema/ControlDock.tsx");
    expect(dock).toContain('aria-hidden="true">AI notes</span>');
    expect(dock).toContain('"AI notes (new)" : "AI notes"');
    expect(dock).not.toContain('"AI assistant');
  });

  it("renders the loading status region empty first and fills it after mount", () => {
    const src = read("components/PageLoading.tsx");
    expect(src).toContain('<div role="status" className="sr-only">');
    expect(src).toContain('useState("")');
    expect(src).toContain("setAnnounced(label)");
  });
});
