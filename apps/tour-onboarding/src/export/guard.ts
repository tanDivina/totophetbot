import { buildRecord, checkRecord, type LoadedSchema, type Session } from "@totophetbot/skeleton";

export type ExportErrorCode = "schema-mismatch" | "not-approved" | "changed";

/** Thrown when an export is asked for a session that is not an approved, intact record (R4.3). */
export class ExportError extends Error {
  readonly code: ExportErrorCode;

  constructor(code: ExportErrorCode, message: string) {
    super(message);
    this.name = "ExportError";
    this.code = code;
  }
}

/**
 * The only way an exporter reads data. Returns the record built from confirmed fields, or
 * throws `ExportError` and produces nothing.
 *
 * Every skeleton transition that changes a field moves the session back to "interviewing" and
 * drops the approval, so `step === "approved"` means nothing changed since approval. Re-running
 * `checkRecord` also catches a stored session that was edited by hand into an invalid record.
 * Messages name the problem, never a value.
 */
export function approvedRecord(session: Session, schema: LoadedSchema): Record<string, unknown> {
  if (session.schemaId !== schema.id) {
    throw new ExportError("schema-mismatch", "the session was made with a different schema");
  }
  if (session.step !== "approved" || session.approval === undefined) {
    throw new ExportError("not-approved", `export needs an approved record, the step is ${session.step}`);
  }
  if (checkRecord(session, schema).step !== "approved") {
    throw new ExportError("changed", "the record no longer passes the schema, so it changed after approval");
  }
  return buildRecord(session);
}
