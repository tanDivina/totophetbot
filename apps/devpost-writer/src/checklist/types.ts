import type { FieldPath } from "@totophetbot/skeleton";

// Data model of the rules checklist (design section 4). The model only ever fills in
// `Requirement`. Statuses and evidence are computed by code in build.ts.

/** Facts about the repo that a rule can be checked against. */
export const REPO_FACT_KEYS = [
  "isPublic",
  "hasLicenseFile",
  "licenseOsiApproved",
  "hasKiroDir",
  "hasSpecs",
  "hasSteering",
  "hasHooks",
] as const;
export type RepoFactKey = (typeof REPO_FACT_KEYS)[number];

export const NUMBER_OPS = ["lte", "gte"] as const;
export type NumberOp = (typeof NUMBER_OPS)[number];

export const DATE_OPS = ["onOrAfter", "onOrBefore"] as const;
export type DateOp = (typeof DATE_OPS)[number];

export type Check =
  | { type: "repoFact"; fact: RepoFactKey }
  /** A confirmed value exists, e.g. "/demoUrl". */
  | { type: "fieldPresent"; path: FieldPath }
  /** e.g. "/videoLengthSeconds" lte 180. */
  | { type: "fieldNumber"; path: FieldPath; op: NumberOp; value: number }
  /** Dates are `YYYY-MM-DD` strings, e.g. "/startDate" onOrAfter "2026-11-10". */
  | { type: "fieldDate"; path: FieldPath; op: DateOp; value: string }
  /** No check the code can run. Always shown as unknown. */
  | { type: "manual" };

export interface Requirement {
  /** r1, r2, ... in the order the rules list them. */
  id: string;
  /** The requirement in plain words. */
  text: string;
  /** Exact rules text it came from. */
  quote: string;
  /** Name of the rules document the quote is in. */
  document: string;
  check: Check;
}

export type Evidence =
  /** A confirmed field of the record. */
  | { kind: "field"; path: FieldPath }
  /** A file the repo reader found. */
  | { kind: "repoFile"; path: string }
  | { kind: "repoFact"; fact: RepoFactKey };

export type ChecklistStatus = "met" | "missing" | "unknown";

export interface ChecklistItem {
  requirement: Requirement;
  status: ChecklistStatus;
  /** Present if and only if `status` is "met". */
  evidence?: Evidence;
  /** Short fixed text written by code. Present for "missing" and "unknown". */
  reason?: string;
}
