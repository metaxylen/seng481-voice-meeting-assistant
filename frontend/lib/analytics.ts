import { countWords, splitSentences } from "@/lib/recap";
import type { SubtitleLine } from "@/lib/roomState";

/**
 * Numbers behind the recap charts (T-43), computed from the captions the room already holds.
 *
 * The protocol carries no audio length for what others say, so talk time is an estimate:
 * words spoken at an ordinary speaking rate. Every number below says what it is made from.
 */

/** About 150 words a minute, the pace of an ordinary conversation. */
export const WORDS_PER_SECOND = 2.5;

/** A spoken line never counts for less than this, so one-word answers still show. */
const MIN_LINE_SEC = 1;

/** The pace chart picks the smallest of these that keeps it at or under `MAX_BUCKETS` columns. */
const BUCKET_STEPS_SEC = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
const MAX_BUCKETS = 12;

export type Segment = { start: number; end: number };

export type SpeakerTalk = {
  name: string;
  /** True for the viewer: drawn in amber, like everywhere else in the app. */
  own: boolean;
  words: number;
  utterances: number;
  /** Estimated seconds spoken. */
  talkSec: number;
  /** Share of all estimated talk time, 0 to 1. */
  share: number;
  /** When they spoke, in seconds from the first line; for the "who spoke when" strips. */
  segments: Segment[];
};

export type LanguageShare = {
  code: string;
  words: number;
  utterances: number;
  /** Share of the words spoken, 0 to 1 (of the utterances when nobody said a word). */
  share: number;
};

export type PaceBucket = {
  /** Seconds from the first line to the start of this bucket. */
  startSec: number;
  sentences: number;
  /** The same count scaled to a minute. */
  perMinute: number;
};

export type Monologue = {
  name: string;
  own: boolean;
  /** Estimated seconds of one speaker talking with nobody else in between. */
  sec: number;
  words: number;
  utterances: number;
};

export type LatencySummary = {
  /** Translated lines that carried timings. */
  samples: number;
  avgMs: number;
  avgSttMs: number;
  avgTranslateMs: number;
};

export type MeetingAnalytics = {
  durationSec: number;
  speakers: SpeakerTalk[];
  totalTalkSec: number;
  languages: LanguageShare[];
  pace: {
    bucketSec: number;
    buckets: PaceBucket[];
    sentences: number;
    /** Sentences per minute over the whole meeting. */
    avgPerMinute: number;
    peakPerMinute: number;
  };
  monologue: Monologue | null;
  /** Lines that were translated into the viewer's language. */
  translations: number;
  /** Null when no translated line carried timings. */
  latency: LatencySummary | null;
};

function spokenText(line: SubtitleLine): string {
  return line.sourceText ?? line.text;
}

/** The language the words were spoken in: the source of a heard line, the own language of your line. */
function spokenLanguage(line: SubtitleLine): string | undefined {
  return line.own ? line.language : (line.sourceLanguage ?? line.language);
}

/** Estimated seconds it took to say `words` words. */
export function estimateTalkSec(words: number): number {
  return words <= 0 ? 0 : Math.max(MIN_LINE_SEC, words / WORDS_PER_SECOND);
}

/** The bucket width, in seconds, for a meeting this long. */
export function chooseBucketSec(durationSec: number): number {
  for (const step of BUCKET_STEPS_SEC) {
    if (Math.floor(durationSec / step) + 1 <= MAX_BUCKETS) return step;
  }
  return BUCKET_STEPS_SEC[BUCKET_STEPS_SEC.length - 1];
}

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

export function computeAnalytics(lines: SubtitleLine[]): MeetingAnalytics | null {
  // The speaker sees `<id>:own`, the listeners see `<id>`: one utterance is counted once.
  const seen = new Set<string>();
  const all = lines.filter((l) => {
    const id = l.id.replace(/:own$/, "");
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  if (all.length === 0) return null;

  const first = Math.min(...all.map((l) => l.ts));
  const last = Math.max(...all.map((l) => l.ts));
  const durationSec = Math.max(0, last - first);

  // Speakers, in the order they first spoke, then sorted by talk time at the end.
  const bySpeaker = new Map<string, SpeakerTalk>();
  const byLanguage = new Map<string, { words: number; utterances: number }>();
  const sentencesAt: { at: number; n: number }[] = [];
  let translations = 0;
  const timed: { stt: number; translate: number; total: number }[] = [];

  let run: { name: string; own: boolean; sec: number; words: number; utterances: number } | null = null;
  let best: Monologue | null = null;
  const closeRun = () => {
    if (run && (!best || run.words > best.words)) best = { ...run };
    run = null;
  };

  for (const line of all) {
    const words = countWords(spokenText(line));
    const sec = estimateTalkSec(words);
    const at = line.ts - first;

    let sp = bySpeaker.get(line.speakerName);
    if (!sp) {
      sp = {
        name: line.speakerName,
        own: line.own,
        words: 0,
        utterances: 0,
        talkSec: 0,
        share: 0,
        segments: [],
      };
      bySpeaker.set(line.speakerName, sp);
    }
    sp.own = sp.own || line.own;
    sp.words += words;
    sp.utterances += 1;
    sp.talkSec += sec;
    // The caption arrives when the sentence is over: the speech lies just before it.
    sp.segments.push({ start: Math.max(0, at - sec), end: at });

    const code = spokenLanguage(line);
    if (code) {
      const entry = byLanguage.get(code) ?? { words: 0, utterances: 0 };
      entry.words += words;
      entry.utterances += 1;
      byLanguage.set(code, entry);
    }

    const sentences = splitSentences(spokenText(line)).length;
    if (sentences > 0) sentencesAt.push({ at, n: sentences });

    if (line.sourceText !== undefined) {
      translations += 1;
      const t = line.timings;
      if (t && finite(t.stt) && finite(t.translate) && finite(t.total)) timed.push(t);
    }

    if (run && run.name === line.speakerName) {
      run.sec += sec;
      run.words += words;
      run.utterances += 1;
    } else {
      closeRun();
      run = { name: line.speakerName, own: line.own, sec, words, utterances: 1 };
    }
  }
  closeRun();

  const speakers = [...bySpeaker.values()];
  const totalTalkSec = speakers.reduce((sum, s) => sum + s.talkSec, 0);
  for (const s of speakers) s.share = totalTalkSec > 0 ? s.talkSec / totalTalkSec : 1 / speakers.length;
  speakers.sort((a, b) => b.talkSec - a.talkSec);

  const langTotalWords = [...byLanguage.values()].reduce((sum, e) => sum + e.words, 0);
  const langTotalUtt = [...byLanguage.values()].reduce((sum, e) => sum + e.utterances, 0);
  const languages: LanguageShare[] = [...byLanguage.entries()]
    .map(([code, e]) => ({
      code,
      words: e.words,
      utterances: e.utterances,
      share: langTotalWords > 0 ? e.words / langTotalWords : e.utterances / langTotalUtt,
    }))
    .sort((a, b) => b.share - a.share);

  const bucketSec = chooseBucketSec(durationSec);
  const count = Math.floor(durationSec / bucketSec) + 1;
  const buckets: PaceBucket[] = Array.from({ length: count }, (_, i) => ({
    startSec: i * bucketSec,
    sentences: 0,
    perMinute: 0,
  }));
  for (const s of sentencesAt) {
    buckets[Math.min(count - 1, Math.floor(s.at / bucketSec))].sentences += s.n;
  }
  for (const b of buckets) b.perMinute = (b.sentences * 60) / bucketSec;
  const sentences = buckets.reduce((sum, b) => sum + b.sentences, 0);

  let latency: LatencySummary | null = null;
  if (timed.length > 0) {
    const avg = (pick: (t: (typeof timed)[number]) => number) =>
      timed.reduce((sum, t) => sum + pick(t), 0) / timed.length;
    latency = {
      samples: timed.length,
      avgMs: avg((t) => t.total),
      avgSttMs: avg((t) => t.stt),
      avgTranslateMs: avg((t) => t.translate),
    };
  }

  return {
    durationSec,
    speakers,
    totalTalkSec,
    languages,
    pace: {
      bucketSec,
      buckets,
      sentences,
      avgPerMinute: durationSec > 0 ? (sentences * 60) / durationSec : 0,
      peakPerMinute: Math.max(...buckets.map((b) => b.perMinute)),
    },
    monologue: best,
    translations,
    latency,
  };
}

/** `83` -> `1:23`: the form a clock or a timer shows. */
export function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Whole minutes and seconds, for counting up. */
export function clockParts(totalSec: number): { minutes: number; seconds: number } {
  const s = Math.max(0, Math.round(totalSec));
  return { minutes: Math.floor(s / 60), seconds: s % 60 };
}

/** `1400` -> `1.4 s`, in two whole numbers so each can count up: `{ whole: 1, tenth: 4 }`. */
export function secondsParts(ms: number): { whole: number; tenth: number } {
  const tenths = Math.max(0, Math.round(ms / 100));
  return { whole: Math.floor(tenths / 10), tenth: tenths % 10 };
}

export function formatSeconds(ms: number): string {
  const { whole, tenth } = secondsParts(ms);
  return `${whole}.${tenth} s`;
}

/** A share as a whole percent; the shares of one chart add up to 100. */
export function percentages(shares: number[]): number[] {
  if (shares.length === 0) return [];
  const floors = shares.map((s) => Math.floor(s * 100));
  let missing = 100 - floors.reduce((a, b) => a + b, 0);
  const order = shares
    .map((s, i) => ({ i, rest: s * 100 - floors[i] }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order) {
    if (missing <= 0) break;
    floors[i] += 1;
    missing -= 1;
  }
  return floors;
}

/** The next round number at or above `value` (7.2 -> 8, 41 -> 50): the top of a chart axis. */
export function niceCeil(value: number): number {
  if (!(value > 0)) return 1;
  const base = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 1.5, 2, 3, 4, 5, 6, 8, 10]) {
    if (m * base >= value - 1e-9) return m * base;
  }
  return 10 * base;
}

export type PaceShape = {
  /** Closed outline of the filled area, in a 100 by 100 box (y grows downward). */
  area: string;
  /** The top edge only, for the stroke. */
  line: string;
  /** Where the busiest bucket sits, in percent of the chart's width and height. */
  peak: { x: number; y: number } | null;
  /** The value at the top of the chart, in sentences per minute. */
  yMax: number;
};

/**
 * The pace chart as SVG path data. The curve passes through the middle of every bucket and
 * runs flat out to both edges; between two buckets it leaves and arrives level, so it never
 * dips below zero or climbs above the busiest bucket.
 */
export function paceShape(pace: MeetingAnalytics["pace"], durationSec: number): PaceShape {
  const yMax = niceCeil(pace.peakPerMinute);
  const r = (v: number) => Math.round(v * 100) / 100;
  const centres = pace.buckets.map((b, i) => {
    const end = Math.min(durationSec, (i + 1) * pace.bucketSec);
    const mid = (b.startSec + Math.max(b.startSec, end)) / 2;
    return {
      x: durationSec > 0 ? (mid / durationSec) * 100 : 50,
      y: 100 - (b.perMinute / yMax) * 100,
    };
  });

  let peak: PaceShape["peak"] = null;
  let best = 0;
  pace.buckets.forEach((b, i) => {
    if (b.perMinute > best) {
      best = b.perMinute;
      peak = { x: r(centres[i].x), y: r(centres[i].y) };
    }
  });

  const points = [...centres];
  if (points[0].x > 0) points.unshift({ x: 0, y: points[0].y });
  if (points[points.length - 1].x < 100) points.push({ x: 100, y: points[points.length - 1].y });

  let line = `M ${r(points[0].x)} ${r(points[0].y)}`;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const mx = (a.x + b.x) / 2;
    line += ` C ${r(mx)} ${r(a.y)} ${r(mx)} ${r(b.y)} ${r(b.x)} ${r(b.y)}`;
  }
  const area = `${line} L ${r(points[points.length - 1].x)} 100 L ${r(points[0].x)} 100 Z`;
  return { area, line, peak, yMax };
}
