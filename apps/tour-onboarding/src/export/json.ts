import type { LoadedSchema, Session } from "@totophetbot/skeleton";
import { approvedRecord } from "./guard.js";

/** The approved record as pretty-printed JSON: confirmed fields only, nothing added. */
export function exportJson(session: Session, schema: LoadedSchema): string {
  return `${JSON.stringify(approvedRecord(session, schema), null, 2)}\n`;
}
