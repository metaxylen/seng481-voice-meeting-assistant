// A round chip with a speaker's initials. Yours is amber; other people get a steady tint
// from their name, so the same person keeps the same colour all meeting (chip, name and the
// thin rule beside their captions). Decorative: the name is always written next to it.
const TINTS = ["sky", "rose", "sand"] as const;

/** Two more colours, used only to keep people apart where a chart needs every speaker different. */
const EXTRA_TINTS = ["mint", "lilac"] as const;

export type SpeakerTint = (typeof TINTS)[number] | (typeof EXTRA_TINTS)[number] | "amber";

/** The colour that belongs to a speaker: amber for you, a tint picked from the name for others. */
export function speakerTint(name: string, own = false): SpeakerTint {
  if (own) return "amber";
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return TINTS[hash % TINTS.length];
}

/**
 * One distinct colour per speaker for a chart: you are amber, everyone else keeps the colour their
 * name picks unless another speaker already has it, then gets the next free one. With more than
 * five other people colours repeat (a room holds six, so that cannot happen in practice).
 */
export function assignTints(people: readonly { name: string; own: boolean }[]): Map<string, SpeakerTint> {
  const result = new Map<string, SpeakerTint>();
  const used = new Set<SpeakerTint>();
  const free = [...TINTS, ...EXTRA_TINTS];
  for (const p of people) {
    if (p.own) {
      result.set(p.name, "amber");
      used.add("amber");
    }
  }
  for (const p of people) {
    if (p.own) continue;
    const wanted = speakerTint(p.name);
    const pick = used.has(wanted) ? (free.find((t) => !used.has(t)) ?? wanted) : wanted;
    result.set(p.name, pick);
    used.add(pick);
  }
  return result;
}

// Written out in full so Tailwind sees every class name.
export const TINT_TEXT: Record<SpeakerTint, string> = {
  amber: "text-amber",
  sky: "text-sky",
  rose: "text-rose",
  sand: "text-sand",
  mint: "text-mint",
  lilac: "text-lilac",
};

export const TINT_BG: Record<SpeakerTint, string> = {
  amber: "bg-amber",
  sky: "bg-sky",
  rose: "bg-rose",
  sand: "bg-sand",
  mint: "bg-mint",
  lilac: "bg-lilac",
};

const CHIP: Record<SpeakerTint, string> = {
  amber: "bg-amber text-page",
  sky: "bg-[#22313a] text-sky",
  rose: "bg-[#3a2a2f] text-rose",
  sand: "bg-[#35312a] text-sand",
  mint: "bg-[#22352b] text-mint",
  lilac: "bg-[#2e2a40] text-lilac",
};

const SIZE = {
  sm: "size-7 text-xs",
  md: "size-8 text-sm",
  lg: "size-10 text-base",
} as const;

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters =
    parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : name.trim().slice(0, 2);
  return letters.toUpperCase();
}

export function SpeakerChip({
  name,
  own = false,
  size = "md",
  className = "",
  tint,
}: {
  name: string;
  own?: boolean;
  /** A colour picked by the caller (charts); by default it comes from the name. */
  tint?: SpeakerTint;
  size?: keyof typeof SIZE;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full font-display font-semibold tracking-wide ${SIZE[size]} ${CHIP[tint ?? speakerTint(name, own)]} ${className}`}
    >
      {initials(name) || "?"}
    </span>
  );
}
