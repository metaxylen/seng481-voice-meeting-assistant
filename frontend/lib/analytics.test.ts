import { describe, expect, it } from "vitest";
import {
  chooseBucketSec,
  clockParts,
  computeAnalytics,
  estimateTalkSec,
  formatClock,
  formatSeconds,
  niceCeil,
  paceShape,
  percentages,
  secondsParts,
  WORDS_PER_SECOND,
} from "@/lib/analytics";
import type { SubtitleLine } from "@/lib/roomState";

const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");

/** A line you said. */
function mine(id: string, ts: number, text: string, name = "Doruk"): SubtitleLine {
  return { id: `${id}:own`, speakerName: name, text, ts, own: true, language: "en" };
}

/** A line heard from someone else, translated into English. */
function heard(
  id: string,
  ts: number,
  name: string,
  src: string,
  text: string,
  timings = { stt: 900, translate: 400, total: 1300 },
  sourceLanguage = "tr",
): SubtitleLine {
  return {
    id,
    speakerName: name,
    text,
    ts,
    own: false,
    language: "en",
    sourceText: src,
    sourceLanguage,
    timings,
  };
}

describe("computeAnalytics", () => {
  it("returns null without lines", () => {
    expect(computeAnalytics([])).toBeNull();
  });

  it("estimates talk time from the words each person said, biggest share first", () => {
    const a = computeAnalytics([
      heard("a", 10, "Serenay", words(5), "x"),
      mine("b", 20, words(25)),
      heard("c", 30, "Serenay", words(10), "x"),
    ])!;
    expect(a.speakers.map((s) => s.name)).toEqual(["Doruk", "Serenay"]);
    const doruk = a.speakers[0];
    const serenay = a.speakers[1];
    expect(doruk.words).toBe(25);
    expect(doruk.talkSec).toBeCloseTo(25 / WORDS_PER_SECOND);
    expect(doruk.own).toBe(true);
    expect(serenay.words).toBe(15);
    expect(serenay.utterances).toBe(2);
    expect(serenay.talkSec).toBeCloseTo(15 / WORDS_PER_SECOND);
    expect(a.totalTalkSec).toBeCloseTo(40 / WORDS_PER_SECOND);
    expect(doruk.share).toBeCloseTo(25 / 40);
    expect(serenay.share).toBeCloseTo(15 / 40);
    expect(doruk.share + serenay.share).toBeCloseTo(1);
  });

  it("counts the original words of a translated line, not the translation", () => {
    const a = computeAnalytics([heard("a", 5, "Serenay", words(4), words(9))])!;
    expect(a.speakers[0].words).toBe(4);
  });

  it("counts an utterance once when it shows as your line and as a heard line", () => {
    const a = computeAnalytics([
      mine("u1", 5, words(5)),
      { ...mine("u1", 5, words(5)), id: "u1", own: false },
    ])!;
    expect(a.speakers[0].utterances).toBe(1);
    expect(a.speakers[0].words).toBe(5);
  });

  it("gives every spoken line at least a second and puts its speech just before the caption", () => {
    const a = computeAnalytics([heard("a", 100, "Serenay", "Tamam", "OK"), mine("b", 110, words(50))])!;
    const serenay = a.speakers.find((s) => s.name === "Serenay")!;
    expect(serenay.talkSec).toBe(1);
    expect(serenay.segments).toEqual([{ start: 0, end: 0 }]);
    const doruk = a.speakers.find((s) => s.name === "Doruk")!;
    // 50 words is 20 s, but only 10 s have passed since the first caption: clipped at the start.
    expect(doruk.segments).toEqual([{ start: 0, end: 10 }]);
  });

  it("splits the words by the language they were spoken in", () => {
    const a = computeAnalytics([
      heard("a", 1, "Serenay", words(30), "x", undefined, "tr"),
      mine("b", 2, words(10)),
      heard("c", 3, "Hans", words(10), "x", undefined, "de"),
    ])!;
    expect(a.languages.map((l) => [l.code, l.words, l.utterances])).toEqual([
      ["tr", 30, 1],
      ["en", 10, 1],
      ["de", 10, 1],
    ]);
    expect(a.languages[0].share).toBeCloseTo(0.6);
    expect(a.languages.reduce((s, l) => s + l.share, 0)).toBeCloseTo(1);
  });

  it("falls back to the utterance count when nobody said a word", () => {
    const a = computeAnalytics([mine("a", 1, ""), heard("b", 2, "S", "", "", undefined, "tr")])!;
    expect(a.languages.map((l) => l.share)).toEqual([0.5, 0.5]);
  });

  it("counts translated lines and averages their timings", () => {
    const a = computeAnalytics([
      heard("a", 1, "S", "a", "a", { stt: 1000, translate: 400, total: 1400 }),
      heard("b", 2, "S", "b", "b", { stt: 800, translate: 200, total: 1000 }),
      mine("c", 3, "hello"),
      // Same language: heard without translation, so not a translation and not in the average.
      { ...heard("d", 4, "E", "x", "x", { stt: 5000, translate: 0, total: 5000 }), sourceText: undefined },
    ])!;
    expect(a.translations).toBe(2);
    expect(a.latency).toEqual({ samples: 2, avgMs: 1200, avgSttMs: 900, avgTranslateMs: 300 });
  });

  it("has no latency when no translated line carried timings", () => {
    const line = heard("a", 1, "S", "a", "a");
    delete line.timings;
    const a = computeAnalytics([line, mine("b", 2, "hi")])!;
    expect(a.translations).toBe(1);
    expect(a.latency).toBeNull();
  });

  it("ignores timings that are not numbers", () => {
    const line = heard("a", 1, "S", "a", "a", { stt: NaN, translate: 1, total: 2 });
    expect(computeAnalytics([line])!.latency).toBeNull();
  });

  it("finds the longest run of one speaker, summed over their consecutive lines", () => {
    const a = computeAnalytics([
      heard("a", 1, "Serenay", words(20), "x"),
      mine("b", 2, words(30)),
      heard("c", 3, "Serenay", words(15), "x"),
      heard("d", 4, "Serenay", words(20), "x"),
      mine("e", 5, words(5)),
    ])!;
    expect(a.monologue).toEqual({
      name: "Serenay",
      own: false,
      words: 35,
      utterances: 2,
      sec: 35 / WORDS_PER_SECOND,
    });
  });

  it("keeps the first run when two are equally long", () => {
    const a = computeAnalytics([mine("a", 1, words(5)), heard("b", 2, "S", words(5), "x")])!;
    expect(a.monologue?.name).toBe("Doruk");
  });

  it("measures the meeting from the first to the last line", () => {
    const a = computeAnalytics([mine("a", 100, "hi"), mine("b", 190.5, "bye")])!;
    expect(a.durationSec).toBeCloseTo(90.5);
  });

  describe("pace", () => {
    it("buckets sentences per minute over a long meeting", () => {
      // 10 minutes: 5 minute-sized buckets would not fit 12 columns, 60 s buckets do (11 columns).
      const a = computeAnalytics([
        mine("a", 1000, "One. Two. Three."),
        mine("b", 1030, "Four!"),
        mine("c", 1100, "Five? Six."),
        mine("d", 1600, "Seven."),
      ])!;
      expect(a.pace.bucketSec).toBe(60);
      expect(a.pace.buckets).toHaveLength(11);
      expect(a.pace.buckets[0]).toEqual({ startSec: 0, sentences: 4, perMinute: 4 });
      expect(a.pace.buckets[1]).toEqual({ startSec: 60, sentences: 2, perMinute: 2 });
      expect(a.pace.buckets[2].sentences).toBe(0);
      expect(a.pace.buckets[10]).toEqual({ startSec: 600, sentences: 1, perMinute: 1 });
      expect(a.pace.sentences).toBe(7);
      expect(a.pace.peakPerMinute).toBe(4);
      expect(a.pace.avgPerMinute).toBeCloseTo(7 / 10);
    });

    it("scales a short bucket to a minute", () => {
      const a = computeAnalytics([mine("a", 0, "One. Two."), mine("b", 4, "Three.")])!;
      expect(a.pace.bucketSec).toBe(1);
      expect(a.pace.buckets).toHaveLength(5);
      expect(a.pace.buckets[0].perMinute).toBe(120);
      expect(a.pace.buckets[4].perMinute).toBe(60);
      expect(a.pace.avgPerMinute).toBeCloseTo(45);
    });

    it("counts a line of words without end punctuation as one sentence", () => {
      const a = computeAnalytics([mine("a", 0, "no full stop here")])!;
      expect(a.pace.sentences).toBe(1);
      expect(a.pace.buckets).toHaveLength(1);
      expect(a.pace.avgPerMinute).toBe(0);
    });
  });
});

describe("chooseBucketSec", () => {
  it("picks the smallest step that keeps at most 12 columns", () => {
    expect(chooseBucketSec(0)).toBe(1);
    expect(chooseBucketSec(11)).toBe(1);
    expect(chooseBucketSec(12)).toBe(2);
    expect(chooseBucketSec(55)).toBe(5);
    expect(chooseBucketSec(120)).toBe(15);
    expect(chooseBucketSec(660)).toBe(60);
    expect(chooseBucketSec(3599)).toBe(300);
    expect(chooseBucketSec(3600)).toBe(600);
    expect(chooseBucketSec(1_000_000)).toBe(3600);
  });
});

describe("estimateTalkSec", () => {
  it("is zero for no words and at least a second for any word", () => {
    expect(estimateTalkSec(0)).toBe(0);
    expect(estimateTalkSec(1)).toBe(1);
    expect(estimateTalkSec(25)).toBe(10);
  });
});

describe("formatting", () => {
  it("writes a clock", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(83)).toBe("1:23");
    expect(formatClock(3601)).toBe("60:01");
    expect(clockParts(83)).toEqual({ minutes: 1, seconds: 23 });
  });

  it("writes seconds with one decimal, in parts that can count up", () => {
    expect(secondsParts(1400)).toEqual({ whole: 1, tenth: 4 });
    expect(secondsParts(640)).toEqual({ whole: 0, tenth: 6 });
    expect(secondsParts(1960)).toEqual({ whole: 2, tenth: 0 });
    expect(formatSeconds(1400)).toBe("1.4 s");
    expect(formatSeconds(0)).toBe("0.0 s");
  });

  it("rounds shares to whole percents that add up to 100", () => {
    expect(percentages([1 / 3, 1 / 3, 1 / 3])).toEqual([34, 33, 33]);
    expect(percentages([0.6, 0.4])).toEqual([60, 40]);
    expect(percentages([1])).toEqual([100]);
    expect(percentages([])).toEqual([]);
    const p = percentages([0.126, 0.874 * 0.5, 0.874 * 0.5]);
    expect(p.reduce((a, b) => a + b, 0)).toBe(100);
  });
});

describe("niceCeil", () => {
  it("rounds up to the next round axis value", () => {
    expect(niceCeil(0)).toBe(1);
    expect(niceCeil(-3)).toBe(1);
    expect(niceCeil(0.4)).toBe(0.4);
    expect(niceCeil(1)).toBe(1);
    expect(niceCeil(1.2)).toBe(1.5);
    expect(niceCeil(7.2)).toBe(8);
    expect(niceCeil(41)).toBe(50);
    expect(niceCeil(100)).toBe(100);
    expect(niceCeil(120)).toBe(150);
  });
});

describe("paceShape", () => {
  const pace = (perMinute: number[], bucketSec: number) => ({
    bucketSec,
    buckets: perMinute.map((p, i) => ({ startSec: i * bucketSec, sentences: 0, perMinute: p })),
    sentences: 0,
    avgPerMinute: 0,
    peakPerMinute: Math.max(...perMinute),
  });

  it("draws through the middle of each bucket, flat to both edges, and marks the peak", () => {
    // Two 60 s buckets over 120 s: middles at 30 s and 90 s -> 25% and 75%.
    const s = paceShape(pace([2, 4], 60), 120);
    expect(s.yMax).toBe(4);
    expect(s.peak).toEqual({ x: 75, y: 0 });
    expect(s.line).toBe("M 0 50 C 12.5 50 12.5 50 25 50 C 50 50 50 0 75 0 C 87.5 0 87.5 0 100 0");
    expect(s.area).toBe(`${s.line} L 100 100 L 0 100 Z`);
  });

  it("places the middle of a short last bucket between its start and the end of the meeting", () => {
    // 90 s meeting, 60 s buckets: the second bucket covers 60-90 s, middle 75 s.
    const s = paceShape(pace([4, 4], 60), 90);
    expect(s.peak?.x).toBeCloseTo(100 / 3, 1);
  });

  it("has no peak when nothing was said, and is flat on a single bucket", () => {
    const s = paceShape(pace([0], 1), 0);
    expect(s.peak).toBeNull();
    expect(s.yMax).toBe(1);
    expect(s.line.startsWith("M 0 100")).toBe(true);
  });
});
