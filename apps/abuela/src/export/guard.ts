import {
  ExportError,
  requireApproved,
  type ExportErrorCode,
  type LoadedSchema,
  type Session,
} from "@totophetbot/skeleton";

// The refusal type is the skeleton's own, so callers handle one error class.
export { ExportError };
export type { ExportErrorCode };

/**
 * The only way an exporter reads data. Returns the approved record, or throws the skeleton's
 * `ExportError` ("not-approved" or "changed-since-approval") and produces nothing. The guard
 * only reads, so the session is never modified (R5.5, R5.6, R6.2, R7.4).
 *
 * A session saved under another schema is refused as "not-approved", because its approval
 * does not apply to this schema. Messages name the problem, never a value.
 */
export function approvedRecord(session: Session, schema: LoadedSchema): Record<string, unknown> {
  if (session.schemaId !== schema.id) {
    throw new ExportError("not-approved", "the session was approved under a different schema");
  }
  return requireApproved(session, schema).summary.record;
}
