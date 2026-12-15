/**
 * Caption text size, chosen by each reader and kept in their browser.
 * Teams, Zoom and Google Meet all let people resize live captions; this is the same idea
 * with three steps. "medium" is the size the room used before this setting existed.
 */
export type CaptionSize = "small" | "medium" | "large";

export const CAPTION_SIZES: ReadonlyArray<{ id: CaptionSize; label: string; name: string }> = [
  { id: "small", label: "A−", name: "Small captions" },
  { id: "medium", label: "A", name: "Medium captions" },
  { id: "large", label: "A+", name: "Large captions" },
];

export const DEFAULT_CAPTION_SIZE: CaptionSize = "medium";
export const CAPTION_SIZE_KEY = "captionSize";

export function parseCaptionSize(value: unknown): CaptionSize {
  return value === "small" || value === "medium" || value === "large" ? value : DEFAULT_CAPTION_SIZE;
}

/** Reads the saved size; storage can be missing or throw (private mode, blocked cookies). */
export function loadCaptionSize(storage: Pick<Storage, "getItem"> | null | undefined): CaptionSize {
  try {
    return parseCaptionSize(storage?.getItem(CAPTION_SIZE_KEY));
  } catch {
    return DEFAULT_CAPTION_SIZE;
  }
}

/** Saves the size; a storage error only means the choice is not remembered next time. */
export function saveCaptionSize(
  storage: Pick<Storage, "setItem"> | null | undefined,
  size: CaptionSize,
): void {
  try {
    storage?.setItem(CAPTION_SIZE_KEY, size);
  } catch {
    // Ignore: the size still applies for this visit.
  }
}

const TEXT_CLASSES: Record<CaptionSize, { newest: string; older: string }> = {
  small: {
    newest: "text-xl leading-snug sm:text-[2rem] sm:leading-[1.15] sm:tracking-[-0.01em]",
    older: "text-lg leading-snug sm:text-[1.375rem] sm:leading-[1.3]",
  },
  medium: {
    newest: "text-[1.75rem] leading-[1.2] sm:text-[2.75rem] sm:leading-[1.12] sm:tracking-[-0.01em]",
    older: "text-xl leading-snug sm:text-[1.625rem] sm:leading-[1.25]",
  },
  large: {
    newest: "text-[2rem] leading-[1.18] sm:text-[3.25rem] sm:leading-[1.08] sm:tracking-[-0.01em]",
    older: "text-2xl leading-snug sm:text-[2.125rem] sm:leading-[1.22]",
  },
};

/** Tailwind classes for a caption line: the newest line is set larger than the older ones. */
export function captionTextClass(size: CaptionSize, newest: boolean): string {
  const classes = TEXT_CLASSES[size];
  return newest ? classes.newest : classes.older;
}

const STAGE_CLASSES: Record<CaptionSize, { line: string; original: string; previous: string }> = {
  small: {
    line: "text-xl leading-snug sm:text-[1.625rem] sm:leading-[1.25]",
    original: "text-sm sm:text-base",
    previous: "text-sm sm:text-base",
  },
  medium: {
    line: "text-[1.375rem] leading-[1.22] sm:text-[2.125rem] sm:leading-[1.16] sm:tracking-[-0.005em]",
    original: "text-base sm:text-lg",
    previous: "text-base sm:text-lg",
  },
  large: {
    line: "text-[1.625rem] leading-[1.2] sm:text-[2.75rem] sm:leading-[1.12] sm:tracking-[-0.01em]",
    original: "text-lg sm:text-xl",
    previous: "text-lg sm:text-xl",
  },
};

/** Tailwind classes for the lower-third caption on the meeting stage: the line, the original, the line before. */
export function stageCaptionClasses(size: CaptionSize) {
  return STAGE_CLASSES[size];
}
