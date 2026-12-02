import { canonicalJson } from "../canonical-json.js";
import { unescapeSegment } from "../schema/tree.js";
import type { FieldPath, LoadedSchema } from "../schema/types.js";
import type { Session } from "../session/index.js";
import type { SummaryRow } from "../summary/index.js";
import { requireApproved } from "./guard.js";

const isIndex = (segment: string): boolean => /^(0|[1-9]\d*)$/.test(segment);

/** "/tours/0/meetingPoint" becomes "tours 1 / meetingPoint". Array items are numbered from 1. */
function headingFor(group: FieldPath): string {
  const parts: string[] = [];
  for (const segment of group.slice(1).split("/")) {
    const last = parts.length - 1;
    if (isIndex(segment) && last >= 0) parts[last] = `${parts[last]} ${Number(segment) + 1}`;
    else parts.push(unescapeSegment(segment));
  }
  return parts.join(" / ");
}

const groupOf = (path: FieldPath): FieldPath => path.slice(0, path.lastIndexOf("/"));

function valueText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null) return canonicalJson(value);
  return String(value);
}

function rowLines(row: SummaryRow): string[] {
  if (row.status === "skipped") return [`- **${row.label}:** _skipped_`];
  const text = valueText(row.value);
  if (!text.includes("\n")) return [`- **${row.label}:** ${text}`];
  return [`- **${row.label}:**`, ...text.split(/\r?\n/).map((line) => (line === "" ? "  >" : `  > ${line}`))];
}

/**
 * The approved summary as Markdown. Top-level fields come first, then one section per nested
 * object or array item, in schema order. The title is the schema `title`, else "Summary".
 * Throws `ExportError` unless the session is approved and unchanged (R5.2).
 */
export function toMarkdown(session: Session, schema: LoadedSchema): string {
  const { summary, approval } = requireApproved(session, schema);

  const groups = new Map<FieldPath, SummaryRow[]>([["", []]]);
  for (const row of summary.rows) {
    const group = groupOf(row.path);
    const rows = groups.get(group);
    if (rows) rows.push(row);
    else groups.set(group, [row]);
  }

  const title = (schema.schema as { title?: unknown }).title;
  const lines: string[] = [`# ${typeof title === "string" && title !== "" ? title : "Summary"}`];
  for (const [group, rows] of groups) {
    if (rows.length === 0) continue;
    lines.push("");
    if (group !== "") lines.push(`## ${headingFor(group)}`, "");
    for (const row of rows) lines.push(...rowLines(row));
  }
  lines.push("", "---", "", `Approved ${approval.at}. Content hash: \`${approval.hash}\`.`);
  return `${lines.join("\n")}\n`;
}
