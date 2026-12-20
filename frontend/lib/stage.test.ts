import { describe, expect, it } from "vitest";
import type { TranslationMessage } from "@/lib/protocol";
import {
  addCaption,
  allPairs,
  audienceParts,
  captionColumns,
  captionTier,
  choosePair,
  isListening,
  nextPair,
  roomLanguages,
  sortLanguages,
  visibleCaptions,
  type StageCaption,
} from "@/lib/stage";

function msg(over: Partial<TranslationMessage> = {}): TranslationMessage {
  return {
    type: "translation",
    utterance_id: "u1",
    speaker_id: "p_1",
    speaker_name: "Serenay",
    source_language: "tr",
    target_language: "en",
    source_text: "Merhaba herkese.",
    text: "Hello everyone.",
    translated: true,
    ts: 1765000000,
    timings_ms: { stt: 1, translate: 1, total: 2 },
    ...over,
  };
}

describe("addCaption", () => {
  it("starts a caption with the original and the first translation", () => {
    const [c] = addCaption([], msg(), 1000);
    expect(c.texts).toEqual({ tr: "Merhaba herkese.", en: "Hello everyone." });
    expect(c.sourceLanguage).toBe("tr");
    expect(c.receivedAt).toBe(1000);
  });

  it("merges the per-language messages of one utterance into one caption", () => {
    let list = addCaption([], msg(), 1000);
    list = addCaption(list, msg({ target_language: "de", text: "Hallo zusammen." }), 1010);
    expect(list).toHaveLength(1);
    expect(list[0].texts).toEqual({ tr: "Merhaba herkese.", en: "Hello everyone.", de: "Hallo zusammen." });
    expect(list[0].receivedAt).toBe(1010);
  });

  it("keeps different utterances apart and in order", () => {
    let list = addCaption([], msg(), 1);
    list = addCaption(list, msg({ utterance_id: "u2", text: "Second." }), 2);
    expect(list.map((c) => c.id)).toEqual(["u1", "u2"]);
  });

  it("does not mutate the previous list", () => {
    const first = addCaption([], msg(), 1);
    const frozen = JSON.stringify(first);
    addCaption(first, msg({ target_language: "de", text: "x" }), 2);
    expect(JSON.stringify(first)).toBe(frozen);
  });

  it("drops the oldest captions beyond the limit", () => {
    let list: StageCaption[] = [];
    for (let i = 0; i < 5; i++) list = addCaption(list, msg({ utterance_id: `u${i}` }), i, 3);
    expect(list.map((c) => c.id)).toEqual(["u2", "u3", "u4"]);
  });

  it("an untranslated caption (same language) still holds the original", () => {
    const [c] = addCaption(
      [],
      msg({ target_language: "tr", text: "Merhaba herkese.", translated: false }),
      1,
    );
    expect(c.texts).toEqual({ tr: "Merhaba herkese." });
  });
});

describe("addCaption speaker id (T-51)", () => {
  it("stores the participant id of the speaker", () => {
    const [c] = addCaption([], msg({ speaker_id: "p_7" }), 1000);
    expect(c.speakerId).toBe("p_7");
  });

  it("two translations of one utterance keep one speaker id", () => {
    let list = addCaption([], msg({ speaker_id: "p_7" }), 1000);
    list = addCaption(list, msg({ speaker_id: "p_7", target_language: "de", text: "Hallo." }), 1010);
    expect(list).toHaveLength(1);
    expect(list[0].speakerId).toBe("p_7");
  });

  it("a caption built without the field (an older caller) is still a valid caption", () => {
    const old: StageCaption = {
      id: "u9",
      speakerName: "Old",
      ts: 1,
      receivedAt: 1,
      sourceLanguage: "en",
      texts: { en: "Hi." },
    };
    expect(captionColumns(old, ["en"])).toHaveLength(1);
    expect(old.speakerId).toBeUndefined();
  });

  it("two people with the same name keep their own ids", () => {
    let list = addCaption([], msg({ utterance_id: "a", speaker_id: "p_1", speaker_name: "Guest" }), 1);
    list = addCaption(list, msg({ utterance_id: "b", speaker_id: "p_2", speaker_name: "Guest" }), 2);
    expect(list.map((c) => c.speakerId)).toEqual(["p_1", "p_2"]);
  });
});

describe("languages and pairs", () => {
  it("sorts in display order, unknown codes last", () => {
    expect(sortLanguages(["de", "xx", "tr", "en", "tr"])).toEqual(["tr", "en", "de", "xx"]);
  });

  it("collects the room languages from speakers and audience", () => {
    expect(
      roomLanguages([{ participant_id: "p_1", name: "A", language: "en" }], { de: 3, tr: 0 }),
    ).toEqual(["en", "de"]);
  });

  it("lists every pair", () => {
    expect(allPairs(["tr", "en", "de"])).toEqual([
      ["tr", "en"],
      ["tr", "de"],
      ["en", "de"],
    ]);
    expect(allPairs(["tr"])).toEqual([["tr"]]);
    expect(allPairs([])).toEqual([]);
  });

  it("starts with the speakers' languages, keeps the pair while it is valid", () => {
    expect(choosePair(["tr", "en", "de"], ["en", "de"], null)).toEqual(["en", "de"]);
    expect(choosePair(["tr", "en", "de"], ["en", "de"], ["tr", "de"])).toEqual(["tr", "de"]);
    expect(choosePair(["tr", "en"], ["tr", "en"], ["tr", "de"])).toEqual(["tr", "en"]);
    expect(choosePair(["tr"], ["tr"], null)).toEqual(["tr"]);
    expect(choosePair([], [], null)).toBeNull();
  });

  it("cycles through the pairs", () => {
    const langs = ["tr", "en", "de"];
    expect(nextPair(langs, ["tr", "en"])).toEqual(["tr", "de"]);
    expect(nextPair(langs, ["en", "de"])).toEqual(["tr", "en"]);
    expect(nextPair(langs, null)).toEqual(["tr", "en"]);
  });
});

describe("what is on screen", () => {
  const caption = addCaption([], msg(), 1)[0];

  it("gives one column per language of the pair, marking the spoken one", () => {
    expect(captionColumns(caption, ["tr", "en"])).toEqual([
      { language: "tr", text: "Merhaba herkese.", spoken: true },
      { language: "en", text: "Hello everyone.", spoken: false },
    ]);
  });

  it("leaves out a column that has no text yet", () => {
    expect(captionColumns(caption, ["tr", "de"]).map((c) => c.language)).toEqual(["tr"]);
  });

  it("shows only the newest captions", () => {
    let list: StageCaption[] = [];
    for (let i = 0; i < 6; i++) list = addCaption(list, msg({ utterance_id: `u${i}` }), i);
    expect(visibleCaptions(list, 3).map((c) => c.id)).toEqual(["u3", "u4", "u5"]);
    expect(visibleCaptions(list, 10)).toHaveLength(6);
  });

  it("listens when nothing was said for a while", () => {
    expect(isListening([], 5000)).toBe(true);
    expect(isListening([caption], 1 + 3000)).toBe(false);
    expect(isListening([caption], 1 + 9000)).toBe(true);
  });

  it("builds the counter parts in display order without empty languages", () => {
    const labels: Record<string, string> = { tr: "Türkçe", en: "English", de: "Deutsch" };
    expect(audienceParts({ de: 5, tr: 52, en: 23, fr: 0 }, (c) => labels[c] ?? c)).toEqual([
      { code: "tr", count: 52, label: "Türkçe" },
      { code: "en", count: 23, label: "English" },
      { code: "de", count: 5, label: "Deutsch" },
    ]);
  });
});

describe("captionTier", () => {
  const col = (text: string) => ({ language: "en", text, spoken: false });
  it("steps the size down for long sentences", () => {
    expect(captionTier([col("Short line.")])).toBe(1);
    expect(captionTier([col("x".repeat(81))])).toBe(2);
    expect(captionTier([col("x".repeat(100)), col("y".repeat(151))])).toBe(3);
    expect(captionTier([])).toBe(1);
  });
});
