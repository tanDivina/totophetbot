import type { FieldPath, LoadedSchema, Session } from "@totophetbot/skeleton";
import { isRecord } from "./guards.js";

// Row helpers for the web skin: which answers exist, how a label or value reads. Pure, and
// they never change a value.

/** A confirmed or skipped field. The shape of a skeleton `SummaryRow`, so both can be listed. */
export interface AnswerRow {
  path: FieldPath;
  status: "confirmed" | "skipped";
  value?: unknown;
}

function propertyTitle(schema: LoadedSchema, name: string): string | undefined {
  const properties = isRecord(schema.schema) ? (schema.schema as Record<string, unknown>)["properties"] : undefined;
  const node = isRecord(properties) ? properties[name] : undefined;
  return isRecord(node) && typeof node["title"] === "string" ? node["title"] : undefined;
}

/**
 * The name of a field as the person reads it. A field inside a group names the group too:
 * "How Kiro was used: Specs".
 */
export function fieldLabel(schema: LoadedSchema, session: Session, path: FieldPath): string {
  const info = schema.fields(session).find((f) => f.path === path);
  const own = info?.title ?? info?.name ?? path;
  const parts = path.split("/").slice(1);
  const group = parts.length > 1 && parts[0] !== undefined ? propertyTitle(schema, parts[0]) : undefined;
  return group === undefined ? own : `${group}: ${own}`;
}

/** A stored value as the person reads it. */
export function displayValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.every((v) => typeof v === "string" || typeof v === "number")) {
    return value.join(", ");
  }
  if (typeof value === "object" && value !== null) return JSON.stringify(value);
  return String(value);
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

export interface Progress {
  done: number;
  total: number;
}

/** Required fields that are confirmed or skipped, out of all required fields. */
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
