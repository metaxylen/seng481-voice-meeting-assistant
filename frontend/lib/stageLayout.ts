/**
 * How many columns the meeting stage uses for `count` tiles (participants, plus the invite tile
 * when you are alone). "wide" is a laptop or projector; "narrow" is a phone.
 * 1-2 people get big tiles, 3-6 a grid, and a bigger room keeps three or four columns and scrolls.
 * A phone never goes past two columns: three tiles in a row leave no room for a name.
 */
export type StageSize = "wide" | "narrow";

export function stageColumns(count: number, size: StageSize): number {
  const n = Math.max(1, Math.floor(count));
  if (size === "narrow") return Math.min(n, 2);
  if (n <= 3) return n;
  if (n === 4) return 2;
  if (n <= 9) return 3;
  return 4;
}

export function stageRows(count: number, size: StageSize): number {
  return Math.ceil(Math.max(1, count) / stageColumns(count, size));
}
