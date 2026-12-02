import type { LoadedSchema, Session } from "@totophetbot/skeleton";
import type { ChecklistItem, ChecklistStatus, Evidence, RepoFactKey } from "../checklist/index.js";
import { fieldLabel } from "./rows.js";

// How a checklist item reads on screen and in the export. Statuses and evidence come from
// buildChecklist (pure code). This file only turns them into plain words.

export const STATUS_LABEL: Record<ChecklistStatus, string> = {
  met: "Met",
  missing: "Missing",
  unknown: "Unknown",
};

const FACT_TEXT: Record<RepoFactKey, string> = {
  isPublic: "The repo is public",
  hasLicenseFile: "The repo has a license file",
  licenseOsiApproved: "The license is OSI approved",
  hasKiroDir: "The repo has a .kiro folder",
  hasSpecs: "The repo has Kiro specs",
  hasSteering: "The repo has Kiro steering files",
  hasHooks: "The repo has Kiro hooks",
};

/** One sentence that starts with a capital and ends with a full stop. */
export function sentence(text: string): string {
  const trimmed = text.trim();
  if (trimmed === "") return trimmed;
  const capital = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?]$/.test(capital) ? capital : `${capital}.`;
}

export function evidenceText(evidence: Evidence, session: Session, schema: LoadedSchema): string {
  switch (evidence.kind) {
    case "field":
      return `Your confirmed answer for ${fieldLabel(schema, session, evidence.path)}`;
    case "repoFile":
      return evidence.path === ".kiro" ? "The .kiro folder in your repo" : `File in your repo: ${evidence.path}`;
    case "repoFact":
      return FACT_TEXT[evidence.fact];
  }
}

/** The evidence of a met item, or the reason for a missing or unknown one. */
export function detailText(item: ChecklistItem, session: Session, schema: LoadedSchema): string {
  if (item.status === "met" && item.evidence !== undefined) return sentence(evidenceText(item.evidence, session, schema));
  return sentence(item.reason ?? "");
}

export interface StatusCounts {
  met: number;
  missing: number;
  unknown: number;
}

export function countStatuses(items: readonly ChecklistItem[]): StatusCounts {
  const counts: StatusCounts = { met: 0, missing: 0, unknown: 0 };
  for (const item of items) counts[item.status] += 1;
  return counts;
}

/** "3 met, 1 missing, 2 unknown" */
export function summaryLine(counts: StatusCounts): string {
  return `${counts.met} met, ${counts.missing} missing, ${counts.unknown} unknown`;
}
