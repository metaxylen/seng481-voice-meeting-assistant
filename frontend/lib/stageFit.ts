// A caption that does not fit its space shrinks a little instead of running under the top bar or
// behind the QR card (T-51). The stage tries these text scales from the largest down.
export const FIT_STEPS = [1, 0.92, 0.84, 0.76, 0.68, 0.6] as const;

/** The largest scale for which `fits(scale)` is true; the smallest one when none fits. */
export function pickFit(fits: (scale: number) => boolean, steps: readonly number[] = FIT_STEPS): number {
  for (const step of steps) if (fits(step)) return step;
  return steps[steps.length - 1];
}

/** "1 person reading live", "5 people reading live". */
export function readingLiveLabel(total: number): string {
  return `${total} ${total === 1 ? "person" : "people"} reading live`;
}
