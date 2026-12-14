import { describe, expect, it } from "vitest";
import {
  filterSubtitleLines,
  formatSubtitleLineForCopy,
  formatTime,
} from "@/lib/subtitles";
import type { SubtitleLine } from "@/lib/roomState";

const SAMPLE_LINES: SubtitleLine[] = [
  {
    id: "1",
    speakerName: "Serenay",
    own: true,
    text: "Let us finalize the deployment timeline today.",
    sourceText: "Bugün dağıtım takvimini netleştirelim.",
    language: "en",
    sourceLanguage: "tr",
    ts: new Date(2026, 0, 1, 14, 2, 11).getTime() / 1000,
  },
  {
    id: "2",
    speakerName: "Umut",
    own: false,
    text: "Agreed, I will review the pull request after lunch.",
    language: "en",
    ts: new Date(2026, 0, 1, 14, 3, 5).getTime() / 1000,
  },
];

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

describe("filterSubtitleLines", () => {
  it("returns all lines when query is blank", () => {
    expect(filterSubtitleLines(SAMPLE_LINES, "   ")).toHaveLength(2);
  });

  it("matches translated text case-insensitively", () => {
    const res = filterSubtitleLines(SAMPLE_LINES, "DEPLOYMENT");
    expect(res.map((l) => l.id)).toEqual(["1"]);
  });

  it("matches original sourceText and speakerName", () => {
    expect(filterSubtitleLines(SAMPLE_LINES, "takvimini").map((l) => l.id)).toEqual(["1"]);
    expect(filterSubtitleLines(SAMPLE_LINES, "umut").map((l) => l.id)).toEqual(["2"]);
  });
});

describe("formatSubtitleLineForCopy", () => {
  it("formats a bilingual line with timestamp, speaker, translation, and original text", () => {
    expect(formatSubtitleLineForCopy(SAMPLE_LINES[0])).toBe(
      "[14:02:11] Serenay: Let us finalize the deployment timeline today. (Bugün dağıtım takvimini netleştirelim.)",
    );
  });

  it("formats a monolingual line without duplicate parentheses", () => {
    expect(formatSubtitleLineForCopy(SAMPLE_LINES[1])).toBe(
      "[14:03:05] Umut: Agreed, I will review the pull request after lunch.",
    );
  });
});