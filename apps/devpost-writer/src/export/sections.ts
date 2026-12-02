import type { StoryDraft } from "../story/types.js";

/** One Devpost section: the record field behind it, the heading and the body text. */
export interface DevpostSection {
  field: string;
  heading: string;
  body: string;
  /** "draft" when the body is the person's story text, "record" when it comes from confirmed values. */
  from: "draft" | "record";
}

/** A story text for one record field. */
export interface StorySection {
  field: string;
  text: string;
}

/** Devpost section order. It matches the `order` values in `schema.json`. */
export const DEVPOST_SECTION_ORDER: readonly { field: string; heading: string }[] = [
  { field: "projectName", heading: "Project name" },
  { field: "tagline", heading: "Tagline" },
  { field: "inspiration", heading: "Inspiration" },
  { field: "whatItDoes", heading: "What it does" },
  { field: "howBuilt", heading: "How we built it" },
  { field: "challenges", heading: "Challenges we ran into" },
  { field: "accomplishments", heading: "Accomplishments that we're proud of" },
  { field: "learned", heading: "What we learned" },
  { field: "whatsNext", heading: "What's next" },
  { field: "builtWith", heading: "Built with" },
  { field: "demoUrl", heading: "Demo URL" },
  { field: "videoUrl", heading: "Video URL" },
  { field: "videoLengthSeconds", heading: "Video length in seconds" },
  { field: "repoUrl", heading: "Repository URL" },
  { field: "license", heading: "License" },
  { field: "category", heading: "Category" },
  { field: "startDate", heading: "Date work started" },
  { field: "toolUsage", heading: "How Kiro was used" },
];

/** Fields whose body the story draft may replace. */
const STORY_FIELDS: ReadonlySet<string> = new Set([
  "inspiration",
  "whatItDoes",
  "howBuilt",
  "challenges",
  "accomplishments",
  "learned",
  "whatsNext",
  "toolUsage",
]);

const TOOL_LABELS: Record<string, string> = {
  specs: "Specs",
  hooks: "Hooks",
  steering: "Steering",
  mcp: "MCP",
  propertyBasedTests: "Property-based tests",
  powers: "Powers",
  customAgents: "Custom agents",
};

function isPresent(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value as object).length > 0;
  return true;
}

function formatValue(field: string, value: unknown): string {
  if (Array.isArray(value)) return value.map((v) => String(v)).join(", ");
  if (field === "toolUsage" && typeof value === "object" && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>).filter(
      ([, v]) => typeof v === "string" && v.trim() !== "",
    );
    const known = Object.keys(TOOL_LABELS);
    entries.sort(([a], [b]) => known.indexOf(a) - known.indexOf(b));
    return entries.map(([k, v]) => `${TOOL_LABELS[k] ?? k}: ${String(v)}`).join("\n");
  }
  return String(value);
}

/**
 * Map the approved record, and optionally the story text, into Devpost-ordered sections.
 * A field that is absent from the record gives no section. Story text only replaces the body of
 * a narrative field that is in the record, so the draft cannot add a section of its own.
 * A whole-text StoryDraft has no per-field split, so it replaces nothing here.
 * Pure: it never changes the record.
 */
export function buildSections(
  record: Readonly<Record<string, unknown>>,
  story?: readonly StorySection[] | StoryDraft,
): DevpostSection[] {
  const drafts = new Map<string, string>();
  if (Array.isArray(story)) {
    for (const s of story as readonly StorySection[]) {
      if (s.text.trim() !== "") drafts.set(s.field, s.text);
    }
  }
  const sections: DevpostSection[] = [];
  for (const { field, heading } of DEVPOST_SECTION_ORDER) {
    const value = record[field];
    if (!isPresent(value)) continue;
    const draft = STORY_FIELDS.has(field) ? drafts.get(field) : undefined;
    sections.push(
      draft !== undefined
        ? { field, heading, body: draft, from: "draft" }
        : { field, heading, body: formatValue(field, value), from: "record" },
    );
  }
  return sections;
}
