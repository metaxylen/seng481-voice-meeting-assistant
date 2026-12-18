import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { languageLabel, LANGUAGES } from "./languages";

describe("languages", () => {
  it("offers Turkish, English and the bonus German in the join form", () => {
    expect(LANGUAGES.map((l) => l.code)).toEqual(["tr", "en", "de"]);
  });

  it("labels German in its own language", () => {
    expect(languageLabel("de")).toBe("Deutsch");
  });

  it("matches the backend's default SUPPORTED_LANGUAGES, so the form never offers a refused language", () => {
    const config = readFileSync(new URL("../../backend/app/config.py", import.meta.url), "utf8");
    const match = config.match(/supported_languages: str = "([^"]+)"/);
    expect(match).not.toBeNull();
    expect(LANGUAGES.map((l) => l.code)).toEqual(match![1].split(","));
  });
});
