import {
  ExportError,
  requireApproved,
  type ExportErrorCode,
  type LoadedSchema,
  type Session,
} from "@totophetbot/skeleton";

// The refusal type is the skeleton's own, so the web skin and the CLI handle one error class.
export { ExportError };
export type { ExportErrorCode };

/**
 * The only way an exporter reads data. Returns the approved record, or throws the skeleton's
 * `ExportError` and produces nothing (R4.3).
 *
 * The check itself is the skeleton's `requireApproved`: the session must be approved, and the
 * summary rebuilt from the stored values must have the approved content hash. A hand-edited or
 * changed session fails there ("not-approved" or "changed-since-approval"). Messages name the
 * problem, never a value.
 *
 * One check stays here: the skeleton guard takes the schema it is given, so a session saved
 * under another schema would be summarized against the wrong rules. Its approval does not
 * apply to this schema, so it is refused as "not-approved".
 */
export function approvedRecord(session: Session, schema: LoadedSchema): Record<string, unknown> {
  if (session.schemaId !== schema.id) {
    throw new ExportError("not-approved", "the session was approved under a different schema");
  }
  return requireApproved(session, schema).summary.record;
}
