import type { FieldPath, LoadedSchema, Session } from "@totophetbot/skeleton";
import type { Lang } from "../labels.js";
import { displayValue, fieldKey, fieldName } from "../prompts/index.js";

// Row helpers for the web skin: which answers exist, how they are grouped by tour, and how a
// label or value reads in the session language. Pure, and they never change a value.

/** A confirmed or skipped field. The shape of a skeleton `SummaryRow`, so both can be grouped. */
export interface AnswerRow {
  path: FieldPath;
  status: "confirmed" | "skipped";
  value?: unknown;
}

/** Every confirmed and skipped field of the session, in ask order. */
export function answeredRows(session: Session, schema: LoadedSchema): AnswerRow[] {
  const rows: AnswerRow[] = [];
  for (const info of schema.fields(session)) {
    const state = session.fields[info.path];
    if (state?.status === "confirmed") rows.push({ path: info.path, status: "confirmed", value: state.value });
    else if (state?.status === "skipped") rows.push({ path: info.path, status: "skipped" });
  }
  return rows;
}

export interface GroupedRows<T> {
  operator: T[];
  tours: { index: number; rows: T[] }[];
}

/** Split rows into the operator's rows and one group per tour, in tour order. */
export function groupRows<T extends { path: FieldPath }>(rows: readonly T[]): GroupedRows<T> {
  const operator: T[] = [];
  const byTour = new Map<number, T[]>();
  for (const row of rows) {
    const match = /^\/tours\/(\d+)\//.exec(row.path);
    if (match?.[1] === undefined) {
      operator.push(row);
      continue;
    }
    const index = Number(match[1]);
    const list = byTour.get(index) ?? [];
    list.push(row);
    byTour.set(index, list);
  }
  const tours = [...byTour.entries()].sort((a, b) => a[0] - b[0]).map(([index, list]) => ({ index, rows: list }));
  return { operator, tours };
}

/** The tour's confirmed name, if there is one. */
export function tourName(rows: readonly AnswerRow[]): string | undefined {
  const row = rows.find((r) => r.status === "confirmed" && fieldKey(r.path) === "tours/name");
  return typeof row?.value === "string" && row.value.trim() !== "" ? row.value.replace(/\s+/g, " ").trim() : undefined;
}

const capitalize = (text: string): string => (text === "" ? text : text.charAt(0).toUpperCase() + text.slice(1));

/** "Meeting place", from the field's name in the session language. */
export function rowLabel(path: FieldPath, lang: Lang): string {
  return capitalize(fieldName(path, lang));
}

/** A stored value as the person reads it. Skipped rows have no value. */
export function rowValue(row: AnswerRow, lang: Lang): string | undefined {
  return row.status === "confirmed" ? displayValue(row.path, row.value, lang) : undefined;
}

export interface Progress {
  done: number;
  total: number;
}

/** Required fields that are confirmed or skipped, out of all required fields known so far. */
export function progressOf(session: Session, schema: LoadedSchema): Progress {
  let done = 0;
  let total = 0;
  for (const info of schema.fields(session)) {
    if (!info.required) continue;
    total += 1;
    const status = session.fields[info.path]?.status;
    if (status === "confirmed" || status === "skipped") done += 1;
  }
  return { done, total };
}
