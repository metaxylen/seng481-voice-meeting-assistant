export function buildTranscriptUrl(baseUrl: string, roomId: string, language: string): string {
  return `${baseUrl}/rooms/${encodeURIComponent(roomId)}/transcript?lang=${encodeURIComponent(language)}`;
}
