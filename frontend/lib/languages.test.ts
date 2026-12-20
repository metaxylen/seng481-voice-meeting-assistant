import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { languageLabel, LANGUAGES } from "./languages";

describe("languages", () => {
  it("offers Turkish, English, German, Spanish and French in the join form", () => {
    expect(LANGUAGES.map((l) => l.code)).toEqual(["tr", "en", "de", "es", "fr"]);
  });

  it("labels each language in its own language", () => {
    expect(languageLabel("de")).toBe("Deutsch");
    expect(languageLabel("es")).toBe("Español");
    expect(languageLabel("fr")).toBe("Français");
  });

  it("matches the backend's default SUPPORTED_LANGUAGES, so the form never offers a refused language", () => {
    const config = readFileSync(new URL("../../backend/app/config.py", import.meta.url), "utf8");
    const match = config.match(/supported_languages: str = "([^"]+)"/);
    expect(match).not.toBeNull();
    expect(LANGUAGES.map((l) => l.code)).toEqual(match![1].split(","));
  });
});
