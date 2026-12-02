import { canonicalJson, sha256Hex } from "../canonical-json.js";
import type { FieldPath, LoadedSchema } from "../schema/types.js";
import { approve, buildRecord, checkRecord } from "../session/index.js";
import type { Session } from "../session/index.js";

/** One line of the approval summary. Only confirmed and skipped fields get a row. */
export type SummaryRow =
  | { path: FieldPath; label: string; status: "confirmed"; value: unknown }
  | { path: FieldPath; label: string; status: "skipped" };

export interface Summary {
  rows: SummaryRow[];
  /** The record built from confirmed values only. */
  record: Record<string, unknown>;
  /** Paths the person skipped, sorted. They are part of the hash. */
  skipped: FieldPath[];
  /** sha-256 hex of the canonical JSON of `record` and `skipped`. */
  hash: string;
}

/**
 * No summary can be built: the session still has fields to settle. `fields` names them (invalid,
 * proposed, in conflict, or required and still empty), sorted. It never carries values.
 */
export type BuildSummaryResult = { ok: true; summary: Summary } | { ok: false; fields: FieldPath[] };

export class SummaryError extends Error {
  readonly fields: FieldPath[];

  constructor(message: string, fields: FieldPath[]) {
    super(message);
    this.name = "SummaryError";
    this.fields = fields;
  }
}

/**
 * The content hash. Equal records and equal skipped paths give equal hashes, and changing any
 * confirmed value, or skipping or unskipping a field, changes it (R5.2).
 */
export function hashSummary(record: unknown, skipped: readonly FieldPath[]): string {
  return sha256Hex(canonicalJson({ record, skipped: [...skipped].sort() }));
}

/** Fields that stop the session from being summarized, sorted. */
function pendingFields(checked: Session, schema: LoadedSchema): FieldPath[] {
  const pending = new Set<FieldPath>(Object.keys(checked.invalid));
  for (const [path, state] of Object.entries(checked.fields)) {
    if (state.status === "proposed" || state.status === "conflict") pending.add(path);
  }
  for (const info of schema.fields(checked)) {
    if (info.required && checked.fields[info.path]?.status === "empty") pending.add(info.path);
  }
  return [...pending].sort();
}

/**
 * Build the approval summary from stored values (R5.1). Pure: it takes no provider, so the
 * model cannot write into it.
 *
 * It runs the same record check as `checkRecord`. The loop runs that check before the approval
 * step, so a failure here means the loop skipped it; the result then lists the fields to settle
 * and carries no hash. This is a safety net, not how a person learns about a bad record.
 * A required field the person skipped is not a failure (R2.2): it is absent from the record.
 */
export function buildSummary(session: Session, schema: LoadedSchema): BuildSummaryResult {
  const checked = checkRecord(session, schema);
  if (checked.step === "interviewing") return { ok: false, fields: pendingFields(checked, schema) };

  const record = buildRecord(session);
  const skipped = Object.entries(session.fields)
    .filter(([, state]) => state.status === "skipped")
    .map(([path]) => path)
    .sort();

  const rows: SummaryRow[] = [];
  for (const info of schema.fields(session)) {
    const state = session.fields[info.path];
    const label = info.title ?? info.name;
    if (state?.status === "confirmed") {
      rows.push({ path: info.path, label, status: "confirmed", value: structuredClone(state.value) });
    } else if (state?.status === "skipped") {
      rows.push({ path: info.path, label, status: "skipped" });
    }
  }

  return { ok: true, summary: { rows, record, skipped, hash: hashSummary(record, skipped) } };
}

/**
 * Approve the session. The hash is computed here from the stored values, so a caller cannot
 * approve a hash that does not match them. Throws `SummaryError` when the session cannot be
 * summarized, and `SessionError` when its step is not "approval".
 */
export function approveSession(session: Session, schema: LoadedSchema, at?: string): Session {
  const result = buildSummary(session, schema);
  if (!result.ok) {
    throw new SummaryError("cannot approve: some fields still need an answer, a confirmation or a fix", result.fields);
  }
  return approve(session, result.summary.hash, at);
}
