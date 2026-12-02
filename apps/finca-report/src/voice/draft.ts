// The text box that sits between the microphone and the interview. Voice fills it live, the person
// reads it and fixes mistakes, and only `draftSend` hands text out (R1.4). Typing works at every
// step, whether or not voice does (R1.5). Pure functions over a small immutable state.

export interface Draft {
  /** What the box shows now. */
  readonly text: string;
  /** What the box held when dictation started. The transcript is added after it. */
  readonly base: string;
  /** Voice is allowed to write into the box. */
  readonly dictating: boolean;
}

export const EMPTY_DRAFT: Draft = { text: "", base: "", dictating: false };

/** Add spoken text after what is already in the box, with one space between. */
export function joinText(base: string, spoken: string): string {
  const added = spoken.trim();
  const before = base.trimEnd();
  if (added === "") return base;
  return before === "" ? added : `${before} ${added}`;
}

/** The microphone starts. Whatever is typed already stays, and speech is added after it. */
export function draftStart(draft: Draft): Draft {
  return { text: draft.text, base: draft.text, dictating: true };
}

/** Interim or final speech arrives. Each transcript replaces the previous one, not adds to it. */
export function draftHeard(draft: Draft, transcript: string): Draft {
  if (!draft.dictating) return draft;
  return { ...draft, text: joinText(draft.base, transcript) };
}

/** The recognition ended. The text stays in the box for the person to review. */
export function draftStopped(draft: Draft): Draft {
  return draft.dictating ? { ...draft, dictating: false } : draft;
}

/**
 * The person typed or corrected the text. Their edit wins: speech that arrives after it is ignored,
 * so a correction is never overwritten. The page should also stop the recognizer.
 */
export function draftEdited(_draft: Draft, text: string): Draft {
  return { text, base: text, dictating: false };
}

/** There is something to send. */
export function canSend(draft: Draft): boolean {
  return draft.text.trim() !== "";
}

/**
 * The only way text leaves the box. Returns the text to send and an empty box, or `undefined` when
 * the box is blank.
 */
export function draftSend(draft: Draft): { text: string; next: Draft } | undefined {
  const text = draft.text.trim();
  if (text === "") return undefined;
  return { text, next: EMPTY_DRAFT };
}
