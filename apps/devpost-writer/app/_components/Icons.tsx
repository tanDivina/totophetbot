// Small inline SVG icons, drawn here. Decorative, so they are hidden from screen readers.
// Every status that uses one also says its meaning in words.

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

/** A tick, for "copied", "approved" and "met". */
export function CheckIcon() {
  return (
    <svg {...base}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/** A cross, for "missing". */
export function CrossIcon() {
  return (
    <svg {...base}>
      <path d="M6.5 6.5l11 11" />
      <path d="M17.5 6.5l-11 11" />
    </svg>
  );
}

/** A question mark in a circle, for "unknown". */
export function QuestionIcon() {
  return (
    <svg {...base}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.6a2.5 2.5 0 0 1 4.8.9c0 1.6-2.4 1.9-2.4 3.5" />
      <path d="M12 16.8h.01" />
    </svg>
  );
}

/** A flag, for a claim the check could not find in the record. */
export function FlagIcon() {
  return (
    <svg {...base}>
      <path d="M6 20.5V4" />
      <path d="M6 4.5h11l-2.2 3.7L17 12H6" />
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

/** The brand mark of the devpost app: a page with a ticked checklist. */
export function BoneMark() {
  return (
    <svg width={28} height={28} viewBox="0 0 28 28" fill="none" aria-hidden focusable={false}>
      <rect width="28" height="28" rx="8" fill="var(--accent)" />
      <rect x="7.5" y="5.5" width="13" height="17" rx="2" fill="#fff" />
      <path d="M10 10.6l1.3 1.3 2.3-2.5M10 15.6l1.3 1.3 2.3-2.5" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15.4 11h2.8M15.4 16h2.8" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
