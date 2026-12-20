import { MicIcon, MicOffIcon } from "@/components/cinema/icons";

export type MicBadgeState = "speaking" | "listening" | "off";

/** What to show for one person, or null (no badge) while their mic state is unknown. */
export function micBadgeState(mic: boolean | null, speaking: boolean): MicBadgeState | null {
  if (mic === false) return "off";
  if (speaking) return "speaking"; // talking means the mic is on, even if no mic message arrived
  return mic === true ? "listening" : null;
}

const WORDS: Record<MicBadgeState, string> = {
  speaking: "speaking",
  listening: "listening",
  off: "mic off",
};

/**
 * A small mic pill: a steady mic while listening, bouncing bars while speaking, a struck-through
 * mic when it is off. `compact` shows the icon only (avatar chips, phone tiles); the words stay
 * for screen readers either way.
 */
export function MicBadge({ state, compact = false }: { state: MicBadgeState; compact?: boolean }) {
  return (
    <span className="mic-badge" data-state={state} data-compact={compact}>
      {state === "speaking" ? (
        <span aria-hidden="true" className="mic-bars">
          <i />
          <i />
          <i />
        </span>
      ) : state === "off" ? (
        <MicOffIcon className="size-3.5" />
      ) : (
        <MicIcon className="size-3.5" />
      )}
      {compact ? <span className="sr-only">{WORDS[state]}</span> : <span className="mic-badge-word">{WORDS[state]}</span>}
    </span>
  );
}
