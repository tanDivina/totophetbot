import { ExportError, requireApproved, toJson, type ExportErrorCode, type LoadedSchema, type Session } from "@totophetbot/skeleton";
import type { ChecklistItem } from "../checklist/index.js";
import { buildSections, toDevpostMarkdown, type StorySection } from "../export/index.js";
import { detailText, STATUS_LABEL, summaryLine, countStatuses } from "./checklist-view.js";
import { currentDraft, type DraftState } from "./sources.js";
import { runClaimCheck, splitStory, storyOrder, unacknowledged } from "./story.js";

// Everything the review screen can copy or download. The Devpost Markdown and the JSON go
// through the skeleton export guard, so a session that is not approved, or changed after
// approval, produces no text at all (R5.2). The checklist Markdown is built from the same
// pure checklist the screen shows.

export type ExportKind = "markdown" | "checklist" | "json";

export interface ExportFile {
  kind: ExportKind;
  fileName: string;
  mime: string;
  content: string;
}

export const FILE_NAMES = {
  markdown: "devpost-story.md",
  checklist: "devpost-checklist.md",
  json: "devpost-record.json",
} as const;

export type ExportBundle =
  | {
      ok: true;
      /** `null` while the draft has flags the person has not looked at. */
      markdown: ExportFile | null;
      /** Flags still waiting for the person. Zero when there is no draft. */
      flagsLeft: number;
      /** Sections of the Markdown that use the person's draft text. The rest use confirmed answers. */
      draftSections: number;
      /** `null` when there is no checklist (no rules were read). */
      checklist: ExportFile | null;
      json: ExportFile;
    }
  | { ok: false; code: ExportErrorCode };

/** A table cell: no pipes or line breaks. */
const cell = (text: string): string => text.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();

/** The rules checklist as a Markdown table. Statuses and evidence are the ones the screen shows. */
export function checklistMarkdown(items: readonly ChecklistItem[], session: Session, schema: LoadedSchema): string {
  const lines = [
    "# Rules checklist",
    "",
    `${summaryLine(countStatuses(items))}.`,
    "",
    "| Status | Requirement | Evidence or reason |",
    "| --- | --- | --- |",
  ];
  for (const item of items) {
    lines.push(
      `| ${STATUS_LABEL[item.status]} | ${cell(item.requirement.text)} | ${cell(detailText(item, session, schema))} |`,
    );
  }
  return `${lines.join("\n")}\n`;
}

export interface ExportInput {
  session: Session;
  schema: LoadedSchema;
  draft: DraftState | null;
  checklist: readonly ChecklistItem[];
}

/**
 * Build every export. Returns the guard's refusal code instead of throwing it.
 *
 * The claim check runs again here on the draft text, so a draft that was edited since the last
 * look cannot reach the Markdown with a flag the person has not seen. While flags are left, the
 * Markdown is withheld (`markdown: null`) and the other files are still given.
 */
export function buildExports(input: ExportInput): ExportBundle {
  const { session, schema, checklist } = input;
  try {
    const { summary } = requireApproved(session, schema);
    const draft = currentDraft(session, input.draft);

    let story: StorySection[] | undefined;
    let flagsLeft = 0;
    if (draft !== null) {
      story = splitStory(draft.text, storyOrder(summary));
      flagsLeft = unacknowledged(runClaimCheck(draft.text, summary.record, schema).flags, draft.acknowledged).length;
    }

    const markdown: ExportFile | null =
      flagsLeft > 0
        ? null
        : {
            kind: "markdown",
            fileName: FILE_NAMES.markdown,
            mime: "text/markdown",
            content: toDevpostMarkdown(session, schema, story),
          };
    const draftSections = buildSections(summary.record, story).filter((s) => s.from === "draft").length;

    return {
      ok: true,
      markdown,
      flagsLeft,
      draftSections,
      checklist:
        checklist.length === 0
          ? null
          : {
              kind: "checklist",
              fileName: FILE_NAMES.checklist,
              mime: "text/markdown",
              content: checklistMarkdown(checklist, session, schema),
            },
      json: { kind: "json", fileName: FILE_NAMES.json, mime: "application/json", content: `${toJson(session, schema)}\n` },
    };
  } catch (error) {
    if (error instanceof ExportError) return { ok: false, code: error.code };
    throw error;
  }
}
