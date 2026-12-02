import type { LoadedSchema } from "../schema/types.js";
import type { Session } from "../session/index.js";
import { requireApproved } from "./guard.js";

/**
 * The approved record as JSON text (two-space indent). It holds confirmed values only, so a
 * skipped field is absent. Throws `ExportError` unless the session is approved and unchanged (R5.2).
 * The record passed the schema check inside `requireApproved`, which accepts a missing required
 * field only when the person skipped it (R2.2).
 */
export function toJson(session: Session, schema: LoadedSchema): string {
  const { summary } = requireApproved(session, schema);
  return JSON.stringify(summary.record, null, 2);
}
