import type { LoadedSchema, Summary } from "@totophetbot/skeleton";
import { DEVPOST_SECTION_ORDER, type StorySection } from "../export/index.js";
import { checkClaims, sectionOrder, type ClaimCheckResult, type ClaimFlag, type ClaimKind } from "../story/index.js";

// Pure helpers around the story draft: the copy-rule pass, the claim check with this app's
// allowed names, the split of the draft into Devpost sections, and the pieces the review screen
// draws (highlighted text, the sentence around a flag). None of them calls a model.

const EM_DASH = "\u2014";

/**
 * The copy rule, enforced by code: no em dash in the draft. A dash between words becomes a
 * comma, and a dash that opens a line is dropped.
 */
export function removeEmDashes(text: string): string {
  if (!text.includes(EM_DASH)) return text;
  return text
    .replace(/^[ \t]*\u2014[ \t]*/gm, "")
    .replace(/[ \t]*\u2014[ \t]*/g, ", ")
    .replace(/,(?:[ \t]*,)+/g, ",")
    .replace(/,\s*([.!?])/g, "$1");
}

// ---------------------------------------------------------------- claim check

/**
 * Names the app itself puts in a draft: Devpost section headings and the field titles. The
 * draft starts each section with its label, and a label is not a claim about the project.
 */
export function allowedNames(schema: LoadedSchema): string[] {
  const names = new Set<string>(DEVPOST_SECTION_ORDER.map((s) => s.heading));
  for (const info of schema.fields({ arrays: {} })) names.add(info.title ?? info.name);
  return [...names];
}

/** Check a draft against the approved record only (R4.2). The repo files are not a source of truth. */
export function runClaimCheck(text: string, record: unknown, schema: LoadedSchema): ClaimCheckResult {
  return checkClaims(text, record, [], { allow: allowedNames(schema) });
}

/** A stable key for a flag, so "keep this" survives an edit that leaves the token alone. */
export function flagKey(flag: ClaimFlag): string {
  return `${flag.kind}:${flag.text.trim().toLowerCase()}`;
}

/** Flags the person has neither fixed nor kept. */
export function unacknowledged(flags: readonly ClaimFlag[], acknowledged: readonly string[]): ClaimFlag[] {
  return flags.filter((flag) => !acknowledged.includes(flagKey(flag)));
}

const MAX_SENTENCE_CHARS = 240;

/** The sentence (or line) a flag sits in, trimmed to a readable length. */
export function sentenceAround(text: string, flag: ClaimFlag): string {
  const stops = /[.!?\n]/;
  let start = flag.location;
  while (start > 0 && !stops.test(text.charAt(start - 1))) start--;
  let end = flag.location + flag.text.length;
  while (end < text.length && !stops.test(text.charAt(end))) end++;
  if (end < text.length && text.charAt(end) !== "\n") end++;
  const sentence = text.slice(start, end).replace(/\s+/g, " ").trim();
  return sentence.length > MAX_SENTENCE_CHARS ? `${sentence.slice(0, MAX_SENTENCE_CHARS).trimEnd()}...` : sentence;
}

export interface Segment {
  text: string;
  /** Set when this piece is the flagged token. */
  flag?: ClaimFlag;
}

/**
 * Cut the draft into plain pieces and flagged pieces, in order. Joining the texts gives the
 * draft back. A flag whose token is no longer at its location (the text was edited) is ignored.
 */
export function highlightSegments(text: string, flags: readonly ClaimFlag[]): Segment[] {
  const ordered = [...flags].sort((a, b) => a.location - b.location);
  const segments: Segment[] = [];
  let cursor = 0;
  for (const flag of ordered) {
    const end = flag.location + flag.text.length;
    if (flag.location < cursor || end > text.length || text.slice(flag.location, end) !== flag.text) continue;
    if (flag.location > cursor) segments.push({ text: text.slice(cursor, flag.location) });
    segments.push({ text: flag.text, flag });
    cursor = end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor) });
  return segments;
}

export const FLAG_KIND_LABEL: Record<ClaimKind, string> = {
  number: "Number",
  url: "Link",
  "product-name": "Name",
};

// ---------------------------------------------------------------- sections

/**
 * The section labels to split a draft on, as `{ field, label }` with `field` the record key the
 * export uses (`inspiration`, not the schema path `/inspiration`). The summary rows are schema
 * paths, and a nested answer such as `/toolUsage/specs` belongs to its top-level field, so its
 * label (`Specs`) starts or continues the `toolUsage` section. The heading of the parent
 * (`How Kiro was used`) is added in front of the first nested label, so a draft that writes
 * that heading as a line splits there too.
 */
export function storyOrder(summary: Summary): { field: string; label: string }[] {
  const order: { field: string; label: string }[] = [];
  const parents = new Set<string>();
  for (const item of sectionOrder(summary)) {
    const [top = "", ...rest] = item.field.replace(/^\//, "").split("/");
    if (top === "") continue;
    if (rest.length > 0 && !parents.has(top)) {
      parents.add(top);
      const heading = DEVPOST_SECTION_ORDER.find((s) => s.field === top)?.heading;
      if (heading !== undefined) order.push({ field: top, label: heading });
    }
    order.push({ field: top, label: item.label });
  }
  return order;
}

const normalizeLabel = (s: string): string =>
  s
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/^[#*_\s]+/, "")
    .replace(/[*_\s:]+$/, "")
    .toLowerCase();

/**
 * Split the draft into one text per Devpost section. The story prompt asks the model to start
 * each section with its label on its own line (`order` is the label list of the approved
 * summary). Text before the first label is dropped. A label that appears twice starts a section
 * only the first time. Sections with no body are left out, so the export falls back to the
 * confirmed answer for that field.
 */
export function splitStory(text: string, order: readonly { field: string; label: string }[]): StorySection[] {
  const byLabel = new Map<string, string>();
  for (const item of order) {
    const key = normalizeLabel(item.label);
    if (!byLabel.has(key)) byLabel.set(key, item.field);
  }

  const sections: StorySection[] = [];
  const seen = new Set<string>();
  let current: { field: string; lines: string[] } | undefined;

  const flush = (): void => {
    if (current === undefined) return;
    const body = current.lines.join("\n").trim();
    if (body !== "") sections.push({ field: current.field, text: body });
    current = undefined;
  };

  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    const field = byLabel.get(normalizeLabel(line));
    if (field !== undefined && !seen.has(field)) {
      flush();
      seen.add(field);
      current = { field, lines: [] };
      continue;
    }
    current?.lines.push(line);
  }
  flush();
  return sections;
}
