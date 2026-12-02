/** A story written by the model after approval. It is a draft only and never changes the record. */
export interface StoryDraft {
  /** Free text from the model, shown to the person for editing. */
  text: string;
  /** Hash of the approved record the draft was written from. */
  recordHash: string;
}

export type ClaimKind = "number" | "url" | "product-name";

/** One thing in the draft that was not found in the approved record or the repo sources. */
export interface ClaimFlag {
  kind: ClaimKind;
  /** The text as written in the draft. */
  text: string;
  /** Character offset of the first occurrence in the draft. */
  location: number;
}

export interface ClaimCheckResult {
  /** True when nothing was flagged. */
  ok: boolean;
  flags: ClaimFlag[];
}
