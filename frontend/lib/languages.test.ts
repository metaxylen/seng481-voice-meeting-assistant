import { describe, expect, it } from "vitest";
import { languageLabel, LANGUAGES } from "./languages";

describe("languages", () => {
  it("offers Turkish, English and the bonus German in the join form", () => {
    expect(LANGUAGES.map((l) => l.code)).toEqual(["tr", "en", "de"]);
  });

  it("labels German in its own language", () => {
    expect(languageLabel("de")).toBe("Deutsch");
  });
});
