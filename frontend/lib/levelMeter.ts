// The ready page's microphone level meter (T-57), as pure functions: the hook reads samples from an
// AnalyserNode and these turn them into the bars. Nothing here records or sends audio.

/** Root mean square of the samples, 0 (silence) to 1 (full scale). Empty input reads as silence. */
export function rms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (const s of samples) sum += s * s;
  return Math.min(1, Math.sqrt(sum / samples.length));
}

/**
 * One step of a peak-style smoother: a rising level moves `attack` of the way to the new value,
 * a falling one only `release` of the way, so the bars jump up with a syllable and sink slowly.
 */
export function smooth(prev: number, next: number, attack: number, release: number): number {
  const rate = next > prev ? attack : release;
  return prev + (next - prev) * rate;
}

/** How many of `n` bars are lit for a level of 0 to 1 (rounded, clamped; NaN reads as 0). */
export function toBars(level: number, n: number): number {
  if (!Number.isFinite(level)) return 0;
  return Math.max(0, Math.min(n, Math.round(level * n)));
}
