import type { SpeakerTint } from "@/components/SpeakerChip";

/** The CSS colour behind each speaker tint (set as `--tint` on a person or a caption). */
export const TINT_VAR: Record<SpeakerTint, string> = {
  volt: "var(--volt)",
  sky: "var(--sky)",
  rose: "var(--rose)",
  sand: "var(--sand)",
  coral: "var(--coral)",
};
