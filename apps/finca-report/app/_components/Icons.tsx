// Small inline SVG icons, drawn here. Decorative, so they are hidden from screen readers.

const base = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: false,
} as const;

/** A tick, for "copied" and "approved". */
export function CheckIcon() {
  return (
    <svg {...base}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/** Two sheets, for "copy". */
export function CopyIcon() {
  return (
    <svg {...base}>
      <rect x="9" y="9" width="11" height="11" rx="2.5" />
      <path d="M15 9V6.5A2.5 2.5 0 0 0 12.5 4h-6A2.5 2.5 0 0 0 4 6.5v6A2.5 2.5 0 0 0 6.5 15H9" />
    </svg>
  );
}

/** An arrow into a tray, for "download". */
export function DownloadIcon() {
  return (
    <svg {...base}>
      <path d="M12 4v10" />
      <path d="M7.5 10.5L12 15l4.5-4.5" />
      <path d="M5 19h14" />
    </svg>
  );
}

/** A microphone on a stand, for "speak". Larger than the other icons, because the button is large. */
export function MicIcon() {
  return (
    <svg {...base} width={34} height={34}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" />
      <path d="M12 18v3" />
      <path d="M8.5 21h7" />
    </svg>
  );
}

/** A filled square, for "stop listening". */
export function StopIcon() {
  return (
    <svg {...base} width={30} height={30} fill="currentColor" strokeWidth={0}>
      <rect x="6" y="6" width="12" height="12" rx="2.5" />
    </svg>
  );
}

/** The brand mark: a leaf on a green tile. */
export function LeafMark() {
  return (
    <svg width={28} height={28} viewBox="0 0 28 28" fill="none" aria-hidden focusable={false}>
      <rect width="28" height="28" rx="8" fill="var(--accent)" />
      <path d="M8 20c0-7 4-11 12-11 0 7-4 11-12 11z" fill="#fff" />
      <path d="M8 20l8-8" stroke="var(--accent)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
