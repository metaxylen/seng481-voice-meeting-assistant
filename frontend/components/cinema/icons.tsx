// Small line icons for the cinema room. Decorative: every button carries its own text label.
type P = { className?: string };
const base = {
  "aria-hidden": true,
  viewBox: "0 0 20 20",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.9,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export const LinkIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M8.5 11.5a3.5 3.5 0 0 0 5 0l2-2a3.5 3.5 0 0 0-5-5l-1 1" />
    <path d="M11.5 8.5a3.5 3.5 0 0 0-5 0l-2 2a3.5 3.5 0 0 0 5 5l1-1" />
  </svg>
);

export const CheckIcon = ({ className = "size-5" }: P) => (
  <svg {...base} strokeWidth={2.2} className={className}>
    <path d="M4.5 10.5 8 14l7.5-8" />
  </svg>
);

export const DownloadIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M10 3v10M6 9l4 4 4-4M4 16h12" />
  </svg>
);

export const PeopleIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <circle cx="7.5" cy="7" r="2.6" />
    <path d="M2.5 16c.4-2.6 2.4-4 5-4s4.6 1.4 5 4" />
    <path d="M13 4.6a2.5 2.5 0 0 1 0 4.8M14.5 12.3c1.6.5 2.7 1.8 3 3.7" />
  </svg>
);

export const TranscriptIcon = ({ className = "size-6" }: P) => (
  <svg {...base} className={className}>
    <path d="M3.5 5h13M3.5 10h13M3.5 15h8" />
  </svg>
);

export const EndIcon = ({ className = "size-6" }: P) => (
  <svg {...base} className={className}>
    <path d="M3 11.2c4-3.6 10-3.6 14 0l-1.4 1.9-2.7-1v-2.1c-1.3-.5-3.5-.5-4.8 0v2.1l-2.7 1z" />
  </svg>
);

export const SpeakerIcon = ({ muted, className = "size-6" }: P & { muted: boolean }) => (
  <svg {...base} className={className}>
    <path d="M3 8v4h3l4 3V5L6 8H3z" />
    {muted ? <path d="M13.5 8l4 4M17.5 8l-4 4" /> : <path d="M13.5 7.5a3.5 3.5 0 0 1 0 5M15.5 5a7 7 0 0 1 0 10" />}
  </svg>
);

/** "Hear voices": headphones, slashed when the other speakers are muted. */
export const VoicesIcon = ({ muted, className = "size-5" }: P & { muted: boolean }) => (
  <svg {...base} className={className}>
    <path d="M4 12v-1.5a6 6 0 0 1 12 0V12" />
    <rect x="3" y="11.5" width="3.5" height="5" rx="1.2" />
    <rect x="13.5" y="11.5" width="3.5" height="5" rx="1.2" />
    {muted ? <path d="M3 3l14 14" /> : null}
  </svg>
);

export const SearchIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <circle cx="9" cy="9" r="5.5" />
    <path d="m13.5 13.5 3.5 3.5" />
  </svg>
);

export const CopyIcon = ({ className = "size-[1.125rem]" }: P) => (
  <svg {...base} strokeWidth={1.7} className={className}>
    <rect x="7" y="7" width="9" height="9" rx="2" />
    <path d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
  </svg>
);

export const CloseIcon = ({ className = "size-5" }: P) => (
  <svg {...base} strokeWidth={2.1} className={className}>
    <path d="m5 5 10 10M15 5 5 15" />
  </svg>
);

export const TextSizeIcon = ({ className = "size-6" }: P) => (
  <svg {...base} className={className}>
    <path d="M2.5 15.5 6.5 5l4 10.5M4 12h5M12 15.5l2.6-6.5 2.4 6.5M12.9 13.6h3.5" />
  </svg>
);

export const MoreIcon = ({ className = "size-6" }: P) => (
  <svg {...base} className={className}>
    <circle cx="5" cy="10" r="1.3" fill="currentColor" />
    <circle cx="10" cy="10" r="1.3" fill="currentColor" />
    <circle cx="15" cy="10" r="1.3" fill="currentColor" />
  </svg>
);

export const OriginalIcon = ({ className = "size-6" }: P) => (
  <svg {...base} className={className}>
    <path d="M3 5.5h8M7 3.5v2M4.4 5.5c.5 2.6 2.4 4.7 5 5.7M9.6 5.5c-.6 2.8-2.7 5-5.6 6" />
    <path d="M10.5 16.5 13.5 9l3 7.5M11.6 14h3.8" />
  </svg>
);

/** The live AI assistant (T-41): a spark, the common sign for AI help in meeting apps. */
export const AssistantIcon = ({ className = "size-6" }: P) => (
  <svg {...base} className={className}>
    <path d="M9 3.5c.5 3.2 2.3 5 5.5 5.5-3.2.5-5 2.3-5.5 5.5-.5-3.2-2.3-5-5.5-5.5 3.2-.5 5-2.3 5.5-5.5z" />
    <path d="M15.5 12.5c.2 1.3.9 2 2.2 2.2-1.3.2-2 .9-2.2 2.2-.2-1.3-.9-2-2.2-2.2 1.3-.2 2-.9 2.2-2.2z" />
  </svg>
);

export const SendIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M10 16V4M5 9l5-5 5 5" />
  </svg>
);

export const MicIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <rect x="7.5" y="2.5" width="5" height="9" rx="2.5" />
    <path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" />
  </svg>
);

export const MicOffIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M7.5 5.5v1.2M12.5 7v1.5a2.5 2.5 0 0 1-3.8 2.1M4.5 9.5a5.5 5.5 0 0 0 8.6 4.5M15.5 9.5c0 .8-.2 1.5-.5 2.2M10 15v2.5M3 3l14 14" />
    <path d="M7.5 6.7V5a2.5 2.5 0 0 1 4.6-1.3" />
  </svg>
);

export const ChatIcon = ({ className = "size-6" }: P) => (
  <svg {...base} className={className}>
    <path d="M4 4.5h12a1.5 1.5 0 0 1 1.5 1.5v6.5A1.5 1.5 0 0 1 16 14H9l-4 3v-3H4a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 4 4.5Z" />
    <path d="M6.5 8.5h7M6.5 11h4" />
  </svg>
);
