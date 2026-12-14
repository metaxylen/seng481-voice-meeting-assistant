import type { ParticipantInfo, SummaryMessage } from "@/lib/protocol";
import type { SubtitleLine } from "@/lib/roomState";
import { formatTime } from "@/lib/subtitles";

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
  return codes.map((c) => c.toUpperCase()).join(" \u21c4 ");
}

/** Splits a summary into sentences so they can appear one after another. */
export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?\u2026])\s+/)
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

/** Sanitizes a room ID into a safe `.md` download filename. */
export function recapExportFilename(roomId?: string): string {
  const slug = (roomId ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug ? `meeting-recap-${slug}.md` : "meeting-recap.md";
}

/** Formats the meeting summary, action items, stats, and transcript into clean Markdown. */
export function formatRecapMarkdown({
  roomId,
  summary,
  lines = [],
  stats,
}: {
  roomId?: string;
  summary: SummaryMessage | null;
  lines?: SubtitleLine[];
  stats?: MeetingStats | null;
}): string {
  const out: string[] = [];
  const title = roomId && roomId.trim() ? `Meeting Recap — ${roomId.trim()}` : "Meeting Recap";
  out.push(`# ${title}`);

  if (stats) {
    const meta: string[] = [];
    meta.push(`Duration: ${stats.durationSec > 0 ? formatDuration(stats.durationSec) : "under a second"}`);
    meta.push(`Participants: ${stats.people}`);
    meta.push(`Utterances: ${stats.utterances}`);
    if (stats.languages.length > 0) {
      meta.push(`Languages: ${formatLanguages(stats.languages)}`);
    }
    out.push("", meta.join(" | "));
  }

  out.push("", "## Summary");
  if (summary && summary.text.trim()) {
    out.push("", summary.text.trim());
  } else {
    out.push("", "_Summary pending._");
  }

  out.push("", "## Action Items");
  if (summary && summary.action_items.length > 0) {
    out.push("");
    for (const item of summary.action_items) {
      out.push(`- [ ] ${item}`);
    }
  } else {
    out.push("", "_No action items._");
  }

  if (lines.length > 0) {
    out.push("", "## Transcript", "");
    for (const line of lines) {
      const stamp = formatTime(line.ts);
      const original =
        line.sourceText && line.sourceText.trim() && line.sourceText.trim() !== line.text.trim()
          ? ` _(${line.sourceText.trim()})_`
          : "";
      out.push(`- **[${stamp}] ${line.speakerName}:** ${line.text}${original}`);
    }
  }

  return `${out.join("\n")}\n`;
}