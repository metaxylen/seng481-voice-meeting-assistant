/** Small badge on the caption that is being read aloud right now (T-45 dubbing). */
export function DubbedBadge({ label }: { label: string | null }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-amber/50 px-2 py-0.5 font-display text-xs font-semibold uppercase tracking-[0.14em] text-amber">
      <svg
        aria-hidden="true"
        width="12"
        height="12"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M11 5 6 9H2v6h4l5 4V5z" />
        <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
      </svg>
      Dubbed
      {label ? <span className="max-sm:sr-only text-soft">· {label}</span> : null}
    </span>
  );
}
