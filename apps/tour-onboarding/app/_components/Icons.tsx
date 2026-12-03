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

/** The brand mark of the tour app. */
export function BoneMark() {
  // The tour mark: a sun rising behind a mountain ridge, as in the start-screen illustration.
  return (
    <svg width={28} height={28} viewBox="0 0 28 28" fill="none" aria-hidden focusable={false}>
      <rect width="28" height="28" rx="8" fill="var(--accent)" />
      <circle cx="17.5" cy="12" r="3.6" fill="#f4d9a6" />
      <path d="M4 21l6.2-7.4 3.6 4.1 3.4-3.3L24 21z" fill="#fff" />
    </svg>
  );
}
