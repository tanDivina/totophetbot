import type { FieldPath, FieldState, LoadedSchema, Session } from "@totophetbot/skeleton";
import type { RepoFacts } from "../sources/types.js";
import type { ChecklistItem, Check, Evidence, RepoFactKey, Requirement } from "./types.js";

// The checklist is built by code from confirmed values and repo facts (R3.3). The model
// never sets a status. A `proposed` value is not evidence: only `confirmed` fields count.

type Outcome =
  | { status: "met"; evidence: Evidence }
  | { status: "missing" | "unknown"; reason: string };

const met = (evidence: Evidence): Outcome => ({ status: "met", evidence });
const missing = (reason: string): Outcome => ({ status: "missing", reason });
const unknown = (reason: string): Outcome => ({ status: "unknown", reason });

/** Shown for every `manual` requirement. */
export const MANUAL_REASON = "Check this one yourself";

/** A real calendar date written as YYYY-MM-DD. */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function stateOf(session: Session, path: FieldPath): FieldState | undefined {
  return Object.hasOwn(session.fields, path) ? session.fields[path] : undefined;
}

function hasContent(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function whyNotConfirmed(state: FieldState | undefined): string {
  switch (state?.status) {
    case "proposed":
      return "waiting for you to confirm this answer";
    case "skipped":
      return "you skipped this question";
    case "conflict":
      return "two different answers, so I need you to pick one";
    case "confirmed":
      return "the answer is empty";
    default:
      return "not answered yet";
  }
}

// ---------------------------------------------------------------- repo facts

function repoFactOutcome(fact: RepoFactKey, facts: RepoFacts | undefined): Outcome {
  if (!facts) return unknown("the repo was not read");
  switch (fact) {
    case "isPublic":
      return facts.isPublic ? met({ kind: "repoFact", fact }) : missing("the repo is not public");
    case "hasLicenseFile":
      return facts.licenseFile
        ? met({ kind: "repoFile", path: facts.licenseFile.path })
        : missing("no license file in the repo");
    case "licenseOsiApproved": {
      const license = facts.licenseFile;
      if (!license) return missing("no license file in the repo");
      if (license.osiApproved === true) return met({ kind: "repoFact", fact });
      if (license.osiApproved === false) return missing("the license is not OSI approved");
      return unknown("the license was not recognized, so I cannot tell if it is OSI approved");
    }
    case "hasKiroDir":
      return facts.hasKiroDir ? met({ kind: "repoFile", path: ".kiro" }) : missing("no .kiro folder in the repo");
    case "hasSpecs": {
      const first = facts.kiro.specs[0];
      return first !== undefined ? met({ kind: "repoFile", path: first }) : missing("no files in .kiro/specs");
    }
    case "hasSteering": {
      const first = facts.kiro.steering[0];
      return first !== undefined ? met({ kind: "repoFile", path: first }) : missing("no files in .kiro/steering");
    }
    case "hasHooks": {
      const first = facts.kiro.hooks[0];
      return first !== undefined ? met({ kind: "repoFile", path: first }) : missing("no files in .kiro/hooks");
    }
  }
}

// ---------------------------------------------------------------- record fields

function fieldOutcome(check: Exclude<Check, { type: "repoFact" | "manual" }>, session: Session, schema: LoadedSchema): Outcome {
  if (!schema.hasField(check.path)) return unknown("this app has no question for that rule");
  const state = stateOf(session, check.path);
  if (state?.status !== "confirmed") return unknown(whyNotConfirmed(state));
  const evidence: Evidence = { kind: "field", path: check.path };
  const value = state.value;

  switch (check.type) {
    case "fieldPresent":
      return hasContent(value) ? met(evidence) : unknown(whyNotConfirmed(state));
    case "fieldNumber": {
      if (typeof value !== "number" || !Number.isFinite(value)) return unknown("the answer is not a number");
      if (check.op === "lte") return value <= check.value ? met(evidence) : missing(`your answer is more than ${check.value}`);
      return value >= check.value ? met(evidence) : missing(`your answer is less than ${check.value}`);
    }
    case "fieldDate": {
      if (!isIsoDate(value)) return unknown("the answer is not a date written as year-month-day");
      // YYYY-MM-DD strings compare correctly as text.
      if (check.op === "onOrAfter") return value >= check.value ? met(evidence) : missing(`your date is before ${check.value}`);
      return value <= check.value ? met(evidence) : missing(`your date is after ${check.value}`);
    }
  }
}

function evaluate(requirement: Requirement, session: Session, facts: RepoFacts | undefined, schema: LoadedSchema): Outcome {
  const check = requirement.check;
  if (check.type === "manual") return unknown(MANUAL_REASON);
  if (check.type === "repoFact") return repoFactOutcome(check.fact, facts);
  return fieldOutcome(check, session, schema);
}

/**
 * Pure. Compare each requirement with the confirmed record and the repo facts (design
 * section 4). `facts` is `undefined` when no repo was read, which makes repo checks `unknown`.
 * An empty field is never proof of absence, so field checks are `missing` only when a
 * confirmed value fails the comparison.
 */
export function buildChecklist(
  requirements: readonly Requirement[],
  session: Session,
  facts: RepoFacts | undefined,
  schema: LoadedSchema,
): ChecklistItem[] {
  return requirements.map((requirement): ChecklistItem => {
    const outcome = evaluate(requirement, session, facts, schema);
    return outcome.status === "met"
      ? { requirement, status: "met", evidence: outcome.evidence }
      : { requirement, status: outcome.status, reason: outcome.reason };
  });
}

// ---------------------------------------------------------------- evidence

function repoFileExists(path: string, fact: RepoFactKey, facts: RepoFacts): boolean {
  switch (fact) {
    case "hasLicenseFile":
      return facts.licenseFile !== undefined && facts.licenseFile.path === path;
    case "hasKiroDir":
      return facts.hasKiroDir && path === ".kiro";
    case "hasSpecs":
      return facts.kiro.specs.includes(path);
    case "hasSteering":
      return facts.kiro.steering.includes(path);
    case "hasHooks":
      return facts.kiro.hooks.includes(path);
    default:
      return false;
  }
}

function repoFactHolds(fact: RepoFactKey, facts: RepoFacts): boolean {
  switch (fact) {
    case "isPublic":
      return facts.isPublic === true;
    case "licenseOsiApproved":
      return facts.licenseFile?.osiApproved === true;
    default:
      return false;
  }
}

/**
 * True when the item's evidence is backed by the record or the sources (R3.2): `met` items
 * point to a confirmed field of the record, a path the repo reader found, or a true fact,
 * and the evidence belongs to the requirement's own check. Items that are not `met` must
 * carry no evidence. Used by the property test in task 4.
 */
export function evidenceExists(item: ChecklistItem, session: Session, facts: RepoFacts | undefined): boolean {
  if (item.status !== "met") return item.evidence === undefined;
  const evidence = item.evidence;
  if (evidence === undefined) return false;
  const check = item.requirement.check;

  switch (evidence.kind) {
    case "field": {
      if (check.type === "repoFact" || check.type === "manual") return false;
      if (evidence.path !== check.path) return false;
      const state = stateOf(session, evidence.path);
      if (state?.status !== "confirmed") return false;
      return check.type !== "fieldPresent" || hasContent(state.value);
    }
    case "repoFile":
      return facts !== undefined && check.type === "repoFact" && repoFileExists(evidence.path, check.fact, facts);
    case "repoFact":
      return facts !== undefined && check.type === "repoFact" && check.fact === evidence.fact && repoFactHolds(evidence.fact, facts);
  }
}

/**
 * Fields to ask about because an `unknown` item needs them (R3.4): the field is still
 * `empty`. A skipped field stays `unknown` and is not asked again. Unique, in checklist order.
 */
export function fieldsToAsk(items: readonly ChecklistItem[], session: Session): FieldPath[] {
  const paths: FieldPath[] = [];
  for (const item of items) {
    if (item.status !== "unknown") continue;
    const check = item.requirement.check;
    if (check.type === "repoFact" || check.type === "manual") continue;
    if (stateOf(session, check.path)?.status !== "empty") continue;
    if (!paths.includes(check.path)) paths.push(check.path);
  }
  return paths;
}
