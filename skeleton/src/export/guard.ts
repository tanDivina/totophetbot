import type { FieldPath, LoadedSchema } from "../schema/types.js";
import type { Session } from "../session/index.js";
import { buildSummary, type Summary } from "../summary/index.js";

export type ExportErrorCode = "not-approved" | "changed-since-approval" | "schema-mismatch";

/** Names a reason and, at most, field paths. Never values (personal data stays out of messages). */
export class ExportError extends Error {
  readonly code: ExportErrorCode;
  readonly fields: FieldPath[];

  constructor(code: ExportErrorCode, message: string, fields: FieldPath[] = []) {
    super(message);
    this.name = "ExportError";
    this.code = code;
    this.fields = fields;
  }
}

export interface ApprovedSummary {
  summary: Summary;
  approval: { hash: string; at: string };
}

/**
 * The gate every exporter goes through (R5.2). It returns the summary only when the session is
 * approved and the summary rebuilt from the current stored values has the approved hash.
 *
 * - "not-approved": the step is not "approved", or no approval is recorded. Any transition that
 *   changes a field also drops the approval, so an edit made through `session/` ends up here.
 * - "changed-since-approval": the session still says "approved" but its values no longer match
 *   the approved hash, or no longer form a record that can be summarized.
 * - "schema-mismatch": the session was made for a different schema than the one given.
 */
export function requireApproved(session: Session, schema: LoadedSchema): ApprovedSummary {
  const approval = session.approval;
  if (session.step !== "approved" || !approval) {
    throw new ExportError("not-approved", "the person has not approved the summary");
  }
  if (session.schemaId !== schema.id) {
    throw new ExportError("schema-mismatch", "the session belongs to a different schema");
  }
  const result = buildSummary(session, schema);
  if (!result.ok) {
    throw new ExportError("changed-since-approval", "the record changed after it was approved", result.fields);
  }
  if (result.summary.hash !== approval.hash) {
    throw new ExportError("changed-since-approval", "the record changed after it was approved");
  }
  return { summary: result.summary, approval: { hash: approval.hash, at: approval.at } };
}
