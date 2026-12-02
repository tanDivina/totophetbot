import { requireApproved, type LoadedSchema, type Session } from "@totophetbot/skeleton";
import { buildSections, type DevpostSection, type StorySection } from "./sections.js";

/**
 * The approved record in Devpost section order, as Markdown.
 * Throws the skeleton `ExportError` unless the session is approved and unchanged (R5.2).
 * The error is not caught, so the refusal reaches the caller as it is.
 */
export function toDevpostMarkdown(
  session: Session,
  schema: LoadedSchema,
  story?: readonly StorySection[],
): string {
  const { summary, approval } = requireApproved(session, schema);
  const sections = buildSections(summary.record as Record<string, unknown>, story);
  const title = sections.find((s) => s.field === "projectName")?.body ?? "Devpost submission";
  const lines: string[] = [`# ${title}`];
  for (const s of sections) {
    if (s.field === "projectName") continue;
    lines.push("", `## ${s.heading}`, "", s.body);
  }
  lines.push("", "---", "", `Approved ${approval.at}. Content hash: \`${approval.hash}\`.`);
  return `${lines.join("\n")}\n`;
}

/**
 * The approved record in Devpost section order, as JSON text (two-space indent).
 * Each section keeps its record field name, heading, body and source.
 * Throws the skeleton `ExportError` unless the session is approved and unchanged (R5.2).
 */
export function toDevpostJson(
  session: Session,
  schema: LoadedSchema,
  story?: readonly StorySection[],
): string {
  const { summary, approval } = requireApproved(session, schema);
  const sections: DevpostSection[] = buildSections(summary.record as Record<string, unknown>, story);
  return JSON.stringify({ approvedAt: approval.at, hash: approval.hash, sections }, null, 2);
}
