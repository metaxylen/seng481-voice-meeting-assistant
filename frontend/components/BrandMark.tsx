// The product mark: two caption bars, the lower one lit volt (the line being said now).
// Decorative; the product name is always written next to it.
export function BrandMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 28 28" className={className} fill="none">
      <rect x="0.5" y="0.5" width="27" height="27" rx="7.5" stroke="var(--line)" />
      <rect x="6" y="9" width="11" height="3" rx="1.5" fill="var(--muted)" />
      <rect x="6" y="15.5" width="16" height="3.5" rx="1.75" fill="var(--volt)" />
    </svg>
  );
}

/** Mark and product name, as used in the top bar of every screen. */
export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <BrandMark />
      <span
        className={`font-display text-lg font-semibold tracking-tight text-fg ${compact ? "max-sm:sr-only" : ""}`}
      >
        Meeting Translate
      </span>
    </span>
  );
}
