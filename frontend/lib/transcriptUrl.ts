/** Download formats of the transcript endpoint: plain text, or subtitle files (T-47). */
export type TranscriptFormat = "txt" | "srt" | "vtt";

export function buildTranscriptUrl(
  baseUrl: string,
  roomId: string,
  language: string,
  format: TranscriptFormat = "txt",
): string {
  const url = `${baseUrl}/rooms/${encodeURIComponent(roomId)}/transcript?lang=${encodeURIComponent(language)}`;
  return format === "txt" ? url : `${url}&format=${format}`;
}
