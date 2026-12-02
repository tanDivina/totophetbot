import type { LoadedSchema, Session } from "@totophetbot/skeleton";
import { approvedRecord } from "./guard.js";

/**
 * The record as pretty-printed JSON, with `reportDate` as the first key. Nothing is added. The
 * keys of a record built by the skeleton come out in path order, which would put `plots` first.
 */
export function jsonForRecord(record: Record<string, unknown>): string {
  const { reportDate, ...rest } = record;
  const ordered = reportDate === undefined ? rest : { reportDate, ...rest };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}

/** The approved record as JSON. Confirmed fields only: a skipped field is absent. */
export function exportJson(session: Session, schema: LoadedSchema): string {
  return jsonForRecord(approvedRecord(session, schema));
}
