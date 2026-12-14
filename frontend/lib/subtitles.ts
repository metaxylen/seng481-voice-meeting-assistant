import type { SubtitleLine } from "@/lib/roomState";

export type SubtitleViewMode = "both" | "translated" | "original";

/** Unix timestamp in seconds to local `HH:MM:SS`. */
export function formatTime(ts: number): string {
  const d = new Date(ts * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** Case-insensitive match across translated text, original source text, and speaker name. */
export function filterSubtitleLines(lines: readonly SubtitleLine[], query: string): SubtitleLine[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...lines];
  return lines.filter((line) => {
    const translated = line.text.toLowerCase();
    const original = (line.sourceText ?? "").toLowerCase();
    const speaker = line.speakerName.toLowerCase();
    return translated.includes(needle) || original.includes(needle) || speaker.includes(needle);
  });
}

/** Format a single subtitle line cleanly for clipboard copy. */
export function formatSubtitleLineForCopy(line: SubtitleLine): string {
  const stamp = formatTime(line.ts);
  const base = `[${stamp}] ${line.speakerName}: ${line.text}`;
  if (line.sourceText && line.sourceText.trim() && line.sourceText.trim() !== line.text.trim()) {
    return `${base} (${line.sourceText})`;
  }
  return base;
}