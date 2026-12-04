import type { FieldPath } from "../schema/types.js";

export type { FieldPath };

/** One value the model proposes for one field (design section 5). */
export interface Proposal {
  /** Any known field path, not only those asked this turn. */
  path: FieldPath;
  /** Must satisfy the field's subschema. */
  value: unknown;
  /** Exact text copied from the reply or a document. */
  quote: string;
  origin: "reply" | "document";
  /** Required when origin is "document". */
  documentIndex?: number;
  certainty: "stated" | "inferred";
  /** Short note on what was assumed, for inferred values. */
  assumption?: string;
  /**
   * True when the person explicitly corrects an earlier answer in this reply ("make that 5").
   * The quote holds the correcting words. A stated reply with this flag replaces a confirmed
   * value instead of making a conflict. Without it, a different value is still a conflict.
   */
  correction?: boolean;
}

/** The input of the `record_extraction` tool. */
export interface Extraction {
  proposals: Proposal[];
  /** Paths the person explicitly declined to answer. */
  skips: FieldPath[];
  /** Asked fields the reply did not answer or answered ambiguously. */
  unclear: FieldPath[];
  /** Proposed fields the person accepted in this reply. */
  confirms: FieldPath[];
}

/** Why a proposal or a confirm was not applied. */
export type RejectionReason =
  | "unknown-path"
  | "quote-not-found"
  | "invalid-value"
  | "missing-document"
  | "skipped-by-person"
  | "not-asked"
  | "not-proposed";

export interface Rejection {
  path: FieldPath;
  reason: RejectionReason;
  /** The rejected proposal, when the rejection came from one. */
  proposal?: Proposal;
}

/** A proposal that passed every check and was applied to the session. */
export interface AcceptedProposal {
  proposal: Proposal;
  /** The state the field ended in. */
  outcome: "confirmed" | "proposed" | "conflict" | "unchanged";
}

export interface ExtractionResult {
  accepted: AcceptedProposal[];
  rejections: Rejection[];
  /** Proposed paths the person accepted this turn and that passed the checks. */
  confirms: FieldPath[];
  /** Paths skipped this turn. */
  skips: FieldPath[];
  /** Paths left as they were. */
  unclear: FieldPath[];
  /** True when the model output did not have the Extraction shape and was dropped whole. */
  malformed: boolean;
}
