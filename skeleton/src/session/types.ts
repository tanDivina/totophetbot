import type { FieldPath } from "../schema/types.js";

export type { FieldPath };

export type FieldStatus = "empty" | "proposed" | "confirmed" | "skipped" | "conflict";

export interface Source {
  /** A person's reply, or a source the app was given. */
  kind: "reply" | "document";
  /** Turn index; for documents, the index in `Session.documents`. */
  turn: number;
  /** Exact text the value came from (R4.4). */
  quote: string;
}

/**
 * The status decides which other properties exist, so "exactly one state per field" (R2.1)
 * is a property of the type. A confirmed or proposed value always has a source (R4.4).
 */
export type FieldState =
  | { status: "empty" }
  | {
      status: "proposed";
      value: unknown;
      source: Source;
      reason: "inferred" | "needs-confirmation";
      assumption?: string;
    }
  | { status: "confirmed"; value: unknown; source: Source }
  | { status: "skipped" }
  | {
      status: "conflict";
      kept: { value: unknown; source: Source };
      incoming: { value: unknown; source: Source };
    };

export interface Turn {
  index: number;
  /** Fields the planner asked about this turn. */
  asked: FieldPath[];
  /** The person's reply text. Kept in the session only, never logged. */
  reply?: string;
}

export type Step = "interviewing" | "approval" | "approved";

export type InvalidReason = "value" | "rule";

export interface Session {
  version: 1;
  /** Schema `$id` or hash; checked on resume. */
  schemaId: string;
  /** Session language, BCP 47 (R3.2). */
  language: string;
  /** One entry per known field path. */
  fields: Record<FieldPath, FieldState>;
  /** Item count per array-of-objects path. Missing means 1. Bookkeeping, not part of the record. */
  arrays: Record<FieldPath, number>;
  /** Fields to ask again: a proposed value failed its subschema ("value") or the field breaks a whole-record rule ("rule"). */
  invalid: Record<FieldPath, InvalidReason>;
  /** Sources the app supplies (e.g. a README). */
  documents: { name: string; text: string }[];
  turns: Turn[];
  step: Step;
  /** Set only when `step` is "approved" (R5.2). */
  approval?: { hash: string; at: string };
}

export type SessionErrorCode =
  | "unknown-field"
  | "unknown-array"
  | "invalid-transition"
  | "invalid-session"
  | "schema-mismatch";

/** Errors name field paths and statuses, never values (personal data stays out of messages). */
export class SessionError extends Error {
  readonly code: SessionErrorCode;
  readonly fieldPath: FieldPath | undefined;

  constructor(code: SessionErrorCode, message: string, fieldPath?: FieldPath) {
    super(message);
    this.name = "SessionError";
    this.code = code;
    this.fieldPath = fieldPath;
  }
}
