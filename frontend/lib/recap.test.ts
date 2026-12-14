import { describe, expect, it } from "vitest";
import type { SubtitleLine } from "@/lib/roomState";
import {
  computeMeetingStats,
  countWords,
  durationParts,
  formatDuration,
  formatLanguages,
  formatRecapMarkdown,
  recapExportFilename,
  splitSentences,
} from "@/lib/recap";

const own: SubtitleLine = {
  id: "u1:own",
  speakerName: "Doruk",
  text: "Sure, I can take the first topic.",
  ts: 100,
  own: true,
  language: "en",
};
const heard: SubtitleLine = {
  id: "u2",
  speakerName: "Serenay",
  text: "Hello, let's start.",
  ts: 160,
  own: false,
  language: "en",
  sourceText: "Merhaba, başlayalım.",
  sourceLanguage: "tr",
};
const person = (name: string, language: string) => ({ participant_id: name, name, language });

describe("computeMeetingStats", () => {
  it("is all zeros for an empty meeting", () => {
    expect(computeMeetingStats([], [])).toEqual({
      durationSec: 0,
      utterances: 0,
      words: 0,
      people: 0,
      languages: [],
    });
  });

  it("measures the length from the first to the last line", () => {
    expect(computeMeetingStats([own, heard], []).durationSec).toBe(60);
  });

  it("counts a single line as zero seconds", () => {
    expect(computeMeetingStats([own], []).durationSec).toBe(0);
  });

  it("counts words in the language they were spoken in", () => {
    // own: 7 words; heard: the original "Merhaba, başlayalım." is 2 words, not the translation's 3
    expect(computeMeetingStats([own, heard], []).words).toBe(9);
  });

  it("counts the same utterance once", () => {
    const dup = { ...heard, id: "u1" };
    expect(computeMeetingStats([own, dup], []).utterances).toBe(1);
  });

  it("uses the larger of the participant list and the speakers", () => {
    const ps = [person("Doruk", "en"), person("Serenay", "tr"), person("Elif", "tr")];
    expect(computeMeetingStats([own, heard], ps).people).toBe(3);
    expect(computeMeetingStats([own, heard], []).people).toBe(2);
  });

  it("lists the viewer's language first, then the others without repeats", () => {
    const ps = [person("Serenay", "tr"), person("Doruk", "en"), person("Max", "de")];
    expect(computeMeetingStats([own, heard], ps, "tr").languages).toEqual(["tr", "en", "de"]);
    expect(computeMeetingStats([own, heard], ps, "en").languages).toEqual(["en", "tr", "de"]);
  });
});

describe("countWords", () => {
  it("handles blanks and extra spaces", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("   ")).toBe(0);
    expect(countWords("  one   two\nthree ")).toBe(3);
  });
});

describe("duration helpers", () => {
  it("splits seconds into minutes and seconds", () => {
    expect(durationParts(0)).toEqual({ minutes: 0, seconds: 0 });
    expect(durationParts(185)).toEqual({ minutes: 3, seconds: 5 });
  });

  it("writes a readable duration", () => {
    expect(formatDuration(42)).toBe("42 s");
    expect(formatDuration(185)).toBe("3 min 5 s");
  });
});

describe("formatLanguages", () => {
  it("joins upper-case codes with the bridge arrow", () => {
    expect(formatLanguages(["tr", "en"])).toBe("TR \u21c4 EN");
    expect(formatLanguages(["en"])).toBe("EN");
  });
});

describe("splitSentences", () => {
  it("splits on sentence ends and keeps the punctuation", () => {
    expect(splitSentences("We met. Revenue is up 12%! Any questions?")).toEqual([
      "We met.",
      "Revenue is up 12%!",
      "Any questions?",
    ]);
  });

  it("returns one item for text without an end mark and none for blank text", () => {
    expect(splitSentences("no end mark")).toEqual(["no end mark"]);
    expect(splitSentences("  ")).toEqual([]);
  });
});

describe("recapExportFilename", () => {
  it("slugifies the room id for a clean markdown filename", () => {
    expect(recapExportFilename(" Sprint 42 / Sync ")).toBe("meeting-recap-sprint-42-sync.md");
    expect(recapExportFilename("")).toBe("meeting-recap.md");
    expect(recapExportFilename(undefined)).toBe("meeting-recap.md");
  });
});

describe("formatRecapMarkdown", () => {
  it("formats room header, stats, summary, action items, and bilingual transcript", () => {
    const stats = computeMeetingStats([own, heard], [], "tr");
    const md = formatRecapMarkdown({
      roomId: "design-sync",
      summary: {
        type: "summary",
        text: "The team aligned on sprint goals.",
        action_items: ["Serenay: share the release checklist"],
        language: "en",
        backend: "gemini",
      },
      lines: [own, heard],
      stats,
    });

    expect(md).toContain("# Meeting Recap — design-sync");
    expect(md).toContain("Duration: 1 min 0 s | Participants: 2 | Utterances: 2 | Languages: TR \u21c4 EN");
    expect(md).toContain("## Summary\n\nThe team aligned on sprint goals.");
    expect(md).toContain("## Action Items\n\n- [ ] Serenay: share the release checklist");
    expect(md).toContain("Doruk:** Sure, I can take the first topic.");
    expect(md).toContain("Serenay:** Hello, let's start. _(Merhaba, başlayalım.)_");
  });

  it("handles missing summary and empty transcript gracefully", () => {
    const md = formatRecapMarkdown({ summary: null });
    expect(md).toContain("# Meeting Recap");
    expect(md).toContain("_Summary pending._");
    expect(md).toContain("_No action items._");
    expect(md).not.toContain("## Transcript");
  });
});