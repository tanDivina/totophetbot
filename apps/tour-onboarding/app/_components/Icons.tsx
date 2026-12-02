// Three small inline SVG icons, drawn here. Decorative, so they are hidden from screen readers.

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

/** The brand mark: a bone, for "tot op het bot". */
export function BoneMark() {
  return (
    <svg width={28} height={28} viewBox="0 0 28 28" fill="none" aria-hidden focusable={false}>
      <rect width="28" height="28" rx="8" fill="var(--accent)" />
      <path d="M9.5 18.5l9-9" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="8.6" cy="17" r="2" fill="#fff" />
      <circle cx="11" cy="19.4" r="2" fill="#fff" />
      <circle cx="17" cy="8.6" r="2" fill="#fff" />
      <circle cx="19.4" cy="11" r="2" fill="#fff" />
    </svg>
  );
}
