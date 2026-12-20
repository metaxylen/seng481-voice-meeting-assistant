// Pure logic for the projector stage (T-39) and the phone page (T-40): merging the captions the
// server sends per language into one caption per utterance, choosing the two languages the stage
// shows side by side, and deciding which lines are on screen.
import type { ParticipantInfo, TranslationMessage } from "@/lib/protocol";

/** One thing a speaker said, with the text we hold in each language. */
export type StageCaption = {
  id: string;
  /** The speaker's participant id (T-51: the stage features their video). Older callers may omit it. */
  speakerId?: string;
  speakerName: string;
  ts: number;
  /** When the newest part of it arrived here (browser clock, ms): drives "listening". */
  receivedAt: number;
  sourceLanguage: string;
  /** language code -> text. Always holds the original under `sourceLanguage`. */
  texts: Record<string, string>;
};

/** Display order for language pickers and the audience counter. */
export const LANGUAGE_ORDER = ["tr", "en", "de", "fr", "es"] as const;

const orderOf = (code: string) => {
  const i = (LANGUAGE_ORDER as readonly string[]).indexOf(code);
  return i === -1 ? LANGUAGE_ORDER.length : i;
};

export function sortLanguages(codes: Iterable<string>): string[] {
  return [...new Set(codes)].sort((a, b) => orderOf(a) - orderOf(b) || a.localeCompare(b));
}

/**
 * Adds one `translation` message. The stage gets one message per language for the same
 * utterance, so messages with the same utterance id are merged into one caption.
 */
export function addCaption(
  captions: readonly StageCaption[],
  msg: TranslationMessage,
  receivedAt: number,
  limit = 60,
): StageCaption[] {
  const index = captions.findLastIndex((c) => c.id === msg.utterance_id);
  const previous = index === -1 ? null : captions[index];
  const texts = { ...(previous?.texts ?? {}) };
  // The server always sends the original with every translation.
  texts[msg.source_language] = msg.source_text;
  texts[msg.target_language] = msg.text;
  const merged: StageCaption = {
    id: msg.utterance_id,
    speakerId: msg.speaker_id,
    speakerName: msg.speaker_name,
    ts: msg.ts,
    receivedAt,
    sourceLanguage: msg.source_language,
    texts,
  };
  const next = previous
    ? captions.map((c, i) => (i === index ? merged : c))
    : [...captions, merged];
  return next.length > limit ? next.slice(next.length - limit) : next;
}

/** Languages the room uses: speakers, then the audience's, in display order. */
export function roomLanguages(
  participants: readonly ParticipantInfo[],
  audienceByLanguage: Readonly<Record<string, number>>,
): string[] {
  return sortLanguages([
    ...participants.map((p) => p.language),
    ...Object.entries(audienceByLanguage)
      .filter(([, n]) => n > 0)
      .map(([code]) => code),
  ]);
}

/** The two languages shown side by side (one when the room only has one). */
export type Pair = readonly [string, string] | readonly [string];

/** All distinct pairs of the given languages, in display order. */
export function allPairs(languages: readonly string[]): Pair[] {
  if (languages.length === 0) return [];
  if (languages.length === 1) return [[languages[0]]];
  const pairs: Pair[] = [];
  for (let i = 0; i < languages.length; i++) {
    for (let j = i + 1; j < languages.length; j++) pairs.push([languages[i], languages[j]]);
  }
  return pairs;
}

const samePair = (a: Pair, b: Pair) => a.length === b.length && a.every((c, i) => c === b[i]);

/**
 * Keeps the current pair while its languages still exist, otherwise starts with the speakers'
 * own two languages (what the people on stage are speaking), then the first available pair.
 */
export function choosePair(
  languages: readonly string[],
  speakerLanguages: readonly string[],
  current: Pair | null,
): Pair | null {
  const pairs = allPairs(languages);
  if (pairs.length === 0) return null;
  if (current && pairs.some((p) => samePair(p, current))) return current;
  const speakers = sortLanguages(speakerLanguages);
  if (speakers.length >= 2) {
    const wanted: Pair = [speakers[0], speakers[1]];
    const match = pairs.find((p) => samePair(p, wanted));
    if (match) return match;
  }
  return pairs[0];
}

/** The next pair when the operator presses "switch languages". */
export function nextPair(languages: readonly string[], current: Pair | null): Pair | null {
  const pairs = allPairs(languages);
  if (pairs.length === 0) return null;
  const at = current ? pairs.findIndex((p) => samePair(p, current)) : -1;
  return pairs[(at + 1) % pairs.length];
}

export type Column = {
  language: string;
  text: string;
  /** This is the language the speaker actually spoke. */
  spoken: boolean;
};

/** The columns for one caption in the chosen pair; a column without text yet is left out. */
export function captionColumns(caption: StageCaption, pair: Pair): Column[] {
  return pair
    .map((language) => ({
      language,
      text: caption.texts[language] ?? "",
      spoken: language === caption.sourceLanguage,
    }))
    .filter((c) => c.text.trim() !== "");
}

/** The newest captions, oldest first: the live one and a few lines of history above it. */
export function visibleCaptions(captions: readonly StageCaption[], count: number): StageCaption[] {
  return captions.slice(Math.max(0, captions.length - count));
}

/** True when nothing was said for a while: the stage shows its "listening" pulse. */
export function isListening(
  captions: readonly StageCaption[],
  nowMs: number,
  quietMs = 7000,
): boolean {
  const last = captions[captions.length - 1];
  if (!last) return true;
  return nowMs - last.receivedAt > quietMs;
}

/** Counter text: "52 reading in Türkçe · 23 in English · 5 in Deutsch". */
export function audienceParts(
  byLanguage: Readonly<Record<string, number>>,
  labelOf: (code: string) => string,
): { code: string; count: number; label: string }[] {
  return sortLanguages(Object.keys(byLanguage))
    .filter((code) => byLanguage[code] > 0)
    .map((code) => ({ code, count: byLanguage[code], label: labelOf(code) }));
}

/**
 * Text size step for the live caption: 1 is the largest. Long sentences step down so they
 * still fit the screen; the smallest step is still above 56 px at 1920x1080.
 */
export function captionTier(columns: readonly Column[]): 1 | 2 | 3 {
  const longest = Math.max(0, ...columns.map((c) => c.text.length));
  if (longest <= 80) return 1;
  if (longest <= 150) return 2;
  return 3;
}
