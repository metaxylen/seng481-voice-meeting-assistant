// Live reactions (T-44): the fixed emoji set, the phone's tap limiter and the plan for what the
// stage floats up for each 250 ms batch the server sends.

export const REACTIONS = [
  { emoji: "👏", label: "Clap" },
  { emoji: "😂", label: "Laugh" },
  { emoji: "😮", label: "Surprised" },
  { emoji: "❤️", label: "Love" },
  { emoji: "🔥", label: "Fire" },
] as const;

export const REACTION_EMOJIS: readonly string[] = REACTIONS.map((r) => r.emoji);

/** The server drops more than this per second per sender; the phone stops earlier, quietly. */
export const TAPS_PER_SECOND = 5;

/** Sliding one-second window. Returns the window to keep and whether this tap may be sent. */
export function allowTap(
  taps: readonly number[],
  nowMs: number,
  perSecond = TAPS_PER_SECOND,
): { taps: number[]; ok: boolean } {
  const recent = taps.filter((t) => nowMs - t < 1000);
  if (recent.length >= perSecond) return { taps: recent, ok: false };
  return { taps: [...recent, nowMs], ok: true };
}

export type FloaterPlan = {
  /** Emojis to float up, one element per floating emoji. */
  floaters: string[];
  /** Set when many people reacted at once: one big burst for the most used emoji. */
  burst: { emoji: string; count: number } | null;
  total: number;
};

/**
 * Turns one batch into what to draw. Every emoji that arrived floats at least once; the
 * rest of the floaters are shared out by count, so 80 people never put 80 nodes on screen.
 */
export function planFloaters(
  counts: Readonly<Record<string, number>>,
  { maxFloaters = 10, burstAt = 14 }: { maxFloaters?: number; burstAt?: number } = {},
): FloaterPlan {
  const entries = Object.entries(counts)
    .filter(([emoji, n]) => REACTION_EMOJIS.includes(emoji) && Number.isFinite(n) && n > 0)
    .map(([emoji, n]) => [emoji, Math.floor(n)] as const)
    .sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  if (total === 0) return { floaters: [], burst: null, total: 0 };

  const budget = Math.max(maxFloaters, entries.length);
  const floaters: string[] = [];
  if (total <= budget) {
    for (const [emoji, n] of entries) for (let i = 0; i < n; i++) floaters.push(emoji);
  } else {
    // Proportional share, at least one each, never more than it was sent.
    let left = budget;
    entries.forEach(([emoji, n], i) => {
      const remainingEntries = entries.length - i - 1;
      const share = Math.max(1, Math.min(n, Math.round((n / total) * budget)));
      const give = Math.min(share, left - remainingEntries);
      for (let k = 0; k < give; k++) floaters.push(emoji);
      left -= give;
    });
  }
  const burst = total >= burstAt ? { emoji: entries[0][0], count: entries[0][1] } : null;
  return { floaters, burst, total };
}

/** Adds a batch to running totals (the reduced-motion counters). */
export function addCounts(
  totals: Readonly<Record<string, number>>,
  batch: Readonly<Record<string, number>>,
): Record<string, number> {
  const next = { ...totals };
  for (const [emoji, n] of Object.entries(batch)) {
    if (REACTION_EMOJIS.includes(emoji) && n > 0) next[emoji] = (next[emoji] ?? 0) + n;
  }
  return next;
}
