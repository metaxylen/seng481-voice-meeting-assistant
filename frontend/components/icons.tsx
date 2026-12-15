// Stroke icons for the meeting room, 24 px grid. All decorative: every button that uses one
// carries a text label (aria-label or visible words).
type IconProps = { className?: string };

function Svg({ className = "size-6", children, fill = false }: IconProps & { children: React.ReactNode; fill?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`shrink-0 ${className}`}
      fill={fill ? "currentColor" : "none"}
      stroke={fill ? "none" : "currentColor"}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

export const MicIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </Svg>
);

export const MicOffIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="M9 9v2a3 3 0 0 0 5.1 2.1M15 10.5V6a3 3 0 0 0-5.7-1.3" />
    <path d="M5 11a7 7 0 0 0 11.2 5.6M19 11a7 7 0 0 1-.6 2.8M12 18v3M3 3l18 18" />
  </Svg>
);

export const LinkIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1" />
    <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" />
  </Svg>
);

export const CheckIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="M5 12.5 9.5 17 19 7" />
  </Svg>
);

export const DownloadIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14" />
  </Svg>
);

export const SpeakerIcon = ({ className, muted = false }: IconProps & { muted?: boolean }) => (
  <Svg className={className}>
    <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4z" />
    {muted ? <path d="m16 9.5 5 5M21 9.5l-5 5" /> : <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />}
  </Svg>
);

/** Caption settings: a small and a large "A". */
export const TextSizeIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="M3 19 8 6l5 13M4.8 15h6.4M14.5 19l3-7.5 3 7.5M15.6 16.5h3.8" />
  </Svg>
);

export const TranscriptIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5v-8z" />
    <path d="M8 8h8M8 11.5h5" />
  </Svg>
);

export const LeaveIcon = ({ className }: IconProps) => (
  <Svg className={className} fill>
    <path d="M12 8.2c-3.2 0-6.1 1-8.2 2.9-.5.5-.6 1.3-.2 1.9l1 1.6c.4.6 1.1.8 1.8.5l2-1c.5-.2.8-.7.8-1.2v-1.2a10 10 0 0 1 5.6 0v1.2c0 .5.3 1 .8 1.2l2 1c.7.3 1.4.1 1.8-.5l1-1.6c.4-.6.3-1.4-.2-1.9C18.1 9.2 15.2 8.2 12 8.2z" />
  </Svg>
);

export const CloseIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Svg>
);

export const SearchIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4 4" />
  </Svg>
);

export const CopyIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <rect x="9" y="9" width="11" height="11" rx="2.5" />
    <path d="M15 9V6.5A2.5 2.5 0 0 0 12.5 4h-6A2.5 2.5 0 0 0 4 6.5v6A2.5 2.5 0 0 0 6.5 15H9" />
  </Svg>
);

export const PlusIcon = ({ className }: IconProps) => (
  <Svg className={className}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);
