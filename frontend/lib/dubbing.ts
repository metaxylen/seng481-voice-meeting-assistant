/** Dubbing (T-45): small, testable rules used by the room screen. */

/** Read-aloud volume while someone else is talking live: low enough not to cover them. */
export const DUCKED_VOLUME = 0.35;

/** Full volume when the room is quiet, ducked while another person is speaking (T-42 signal). */
export function dubbingVolume(othersSpeaking: boolean): number {
  return othersSpeaking ? DUCKED_VOLUME : 1;
}

/** "Voice 1", "Voice 2", … for the badge; null when the server sent no voice. */
export function voiceLabel(voice: number | null | undefined): string | null {
  return typeof voice === "number" && voice >= 0 ? `Voice ${voice + 1}` : null;
}
