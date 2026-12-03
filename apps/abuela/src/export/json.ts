import type { LoadedSchema, Session } from "@totophetbot/skeleton";
import { approvedRecord } from "./guard.js";

/**
 * The approved record as pretty-printed JSON (two-space indent, trailing newline).
 * Confirmed fields only, nothing added. Throws the guard's `ExportError` and produces
 * no output when the session is not approved or changed since approval (R7.1, R7.2, R7.4).
 */
export function exportJson(session: Session, schema: LoadedSchema): string {
  return `${JSON.stringify(approvedRecord(session, schema), null, 2)}\n`;
}
