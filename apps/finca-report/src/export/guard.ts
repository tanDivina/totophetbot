import {
  ExportError,
  requireApproved,
  type ExportErrorCode,
  type LoadedSchema,
  type Session,
} from "@totophetbot/skeleton";

// The refusal type is the skeleton's own, so the web skin handles one error class for every app.
export { ExportError };
export type { ExportErrorCode };

/**
 * The only way an exporter reads data. Returns the approved record, or throws the skeleton's
 * `ExportError` and produces nothing (R6.5).
 *
 * The check is the skeleton's `requireApproved`. The session must be approved, it must belong to
 * the schema it is given, and the summary rebuilt from the stored values must have the approved
 * content hash. A session changed after approval fails as "not-approved" (an edit through the
 * skeleton drops the approval) or "changed-since-approval" (the stored values no longer match
 * the hash). Messages name the problem and field paths, never a value.
 */
export function approvedRecord(session: Session, schema: LoadedSchema): Record<string, unknown> {
  return requireApproved(session, schema).summary.record;
}
