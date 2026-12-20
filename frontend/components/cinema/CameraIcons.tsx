// Camera icons for the dock button, in the same line style as icons.tsx. Decorative only.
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

const Body = () => (
  <>
    <rect x="2.5" y="5.5" width="10.5" height="9" rx="2" />
    <path d="m13 9 4.5-2.5v7L13 11" />
  </>
);

export const CameraOnIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <Body />
  </svg>
);

export const CameraOffIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <Body />
    <path d="M3 3l14 14" />
  </svg>
);

export const CameraBlockedIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <rect x="2.5" y="5.5" width="10.5" height="9" rx="2" />
    <path d="m13 9 4.5-2.5v7L13 11" />
    <circle cx="15" cy="4.5" r="2.6" fill="var(--page)" />
    <path d="M13.4 6.1l3.2-3.2" />
  </svg>
);
