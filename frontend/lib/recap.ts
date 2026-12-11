import type { ParticipantInfo } from "@/lib/protocol";
import type { SubtitleLine } from "@/lib/roomState";

export type MeetingStats = {
  /** Seconds from the first to the last subtitle line (a lower bound of the real length). */
  durationSec: number;
  /** Distinct utterances heard in the room. */
  utterances: number;
  /** Words spoken, counted in the language each speaker used. */
  words: number;
  /** People in the room: the larger of the participant list and the distinct speakers. */
  people: number;
  /** Language codes in play, the viewer's own language first. */
  languages: string[];
};

/** A translation line carries the original words in `sourceText`; the other lines are the original. */
function spokenText(line: SubtitleLine): string {
  return line.sourceText ?? line.text;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
}

/**
 * Numbers for the recap, computed from what the room already holds. `ownLanguage` goes first in
 * `languages`, so the bridge reads "TR ⇄ EN" for the Turkish speaker and "EN ⇄ TR" for the other.
 */
export function computeMeetingStats(
  lines: SubtitleLine[],
  participants: ParticipantInfo[],
  ownLanguage?: string,
): MeetingStats {
  const ids = new Set<string>();
  const speakers = new Set<string>();
  const languages: string[] = ownLanguage ? [ownLanguage] : [];
  const addLanguage = (code: string | undefined) => {
    if (code && !languages.includes(code)) languages.push(code);
  };
  let words = 0;
  let first = Infinity;
  let last = -Infinity;

  for (const line of lines) {
    // The speaker sees `<id>:own`, the listeners see `<id>`: both are the same utterance.
    ids.add(line.id.replace(/:own$/, ""));
    speakers.add(line.speakerName);
    words += countWords(spokenText(line));
    first = Math.min(first, line.ts);
    last = Math.max(last, line.ts);
    addLanguage(line.sourceLanguage ?? line.language);
    addLanguage(line.language);
  }
  for (const p of participants) addLanguage(p.language);

  return {
    durationSec: lines.length > 0 ? Math.max(0, Math.round(last - first)) : 0,
    utterances: ids.size,
    words,
    people: Math.max(participants.length, speakers.size),
    languages,
  };
}

/** `[0, 42]` for 42 s, `[3, 5]` for 3 min 5 s: the two parts the recap counts up. */
export function durationParts(totalSec: number): { minutes: number; seconds: number } {
  const s = Math.max(0, Math.round(totalSec));
  return { minutes: Math.floor(s / 60), seconds: s % 60 };
}

/** Plain text for screen readers: `3 min 5 s`, `42 s`. */
export function formatDuration(totalSec: number): string {
  const { minutes, seconds } = durationParts(totalSec);
  return minutes > 0 ? `${minutes} min ${seconds} s` : `${seconds} s`;
}

/** `["tr", "en"]` -> `TR ⇄ EN`. */
export function formatLanguages(codes: string[]): string {
  return codes.map((c) => c.toUpperCase()).join(" ⇄ ");
}

/** Splits a summary into sentences so they can appear one after another. */
export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter((s) => s !== "");
}
