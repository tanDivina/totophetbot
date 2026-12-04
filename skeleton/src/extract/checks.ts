/**
 * The code checks run on each proposal. Order: shape, path known, value valid, quote found,
 * document source, conflict, vague answer. Each returns a pass or a typed rejection.
 * No check trusts the model.
 */

import { canonicalJson } from "../canonical-json.js";
import type { LoadedSchema } from "../schema/index.js";
import type { FieldState, Session } from "../session/index.js";
import type { Extraction, Proposal, Rejection, RejectionReason } from "./types.js";

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isPathList = (v: unknown): v is string[] => Array.isArray(v) && v.every((p) => typeof p === "string");

function isProposal(v: unknown): v is Proposal {
  if (!isRecord(v)) return false;
  if (typeof v["path"] !== "string" || typeof v["quote"] !== "string") return false;
  if (!("value" in v)) return false;
  if (v["origin"] !== "reply" && v["origin"] !== "document") return false;
  if (v["certainty"] !== "stated" && v["certainty"] !== "inferred") return false;
  if (v["documentIndex"] !== undefined && !Number.isInteger(v["documentIndex"])) return false;
  if (v["assumption"] !== undefined && typeof v["assumption"] !== "string") return false;
  if (v["correction"] !== undefined && typeof v["correction"] !== "boolean") return false;
  return true;
}

/** Check 1: the model output has the Extraction shape. Otherwise the whole output is dropped. */
export function isExtraction(input: unknown): input is Extraction {
  if (!isRecord(input)) return false;
  const { proposals, skips, unclear, confirms } = input;
  return (
    Array.isArray(proposals) &&
    proposals.every(isProposal) &&
    isPathList(skips) &&
    isPathList(unclear) &&
    isPathList(confirms)
  );
}

export type CheckResult<Extra extends object = object> =
  | ({ ok: true } & Extra)
  | { ok: false; rejection: Rejection };

const reject = (proposal: Proposal, reason: RejectionReason): { ok: false; rejection: Rejection } => ({
  ok: false,
  rejection: { path: proposal.path, reason, proposal },
});

/** Lower case and collapse runs of whitespace, so a quote may differ in case and spacing only. */
export function normalizeText(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

/** Check 2: the path is a known field path of the schema. */
export function checkPathKnown(proposal: Proposal, schema: LoadedSchema): CheckResult {
  return schema.hasField(proposal.path) ? { ok: true } : reject(proposal, "unknown-path");
}

/** Check 3: the value satisfies the subschema of the field. */
export function checkValueValid(proposal: Proposal, schema: LoadedSchema): CheckResult {
  return schema.validateField(proposal.path, proposal.value).ok ? { ok: true } : reject(proposal, "invalid-value");
}

/**
 * Check 4: the quote appears in the person's reply (origin "reply") or in the named document
 * (origin "document"). Case and repeated whitespace are ignored. An empty quote never passes.
 */
export function checkQuoteFound(proposal: Proposal, reply: string, documents: Session["documents"]): CheckResult {
  let source = reply;
  if (proposal.origin === "document") {
    const index = proposal.documentIndex;
    const doc = index !== undefined && Number.isInteger(index) ? documents[index] : undefined;
    if (doc === undefined) return reject(proposal, "missing-document");
    source = doc.text;
  }
  const quote = normalizeText(proposal.quote);
  return quote !== "" && normalizeText(source).includes(quote) ? { ok: true } : reject(proposal, "quote-not-found");
}

/**
 * Check 5: a value from a document never becomes confirmed here, so the pass says
 * `proposedOnly`. A document value for a field the person skipped is dropped (R2.2).
 */
export function checkDocumentSource(
  proposal: Proposal,
  state: FieldState | undefined,
): CheckResult<{ proposedOnly: boolean }> {
  if (proposal.origin !== "document") return { ok: true, proposedOnly: false };
  if (state?.status === "skipped") return reject(proposal, "skipped-by-person");
  return { ok: true, proposedOnly: true };
}

/** A stated value from the person's reply that the model marked as an explicit correction. */
export function isExplicitCorrection(proposal: Proposal): boolean {
  return proposal.correction === true && proposal.origin === "reply" && proposal.certainty === "stated";
}

export type ConflictKind = "none" | "unchanged" | "conflict" | "correction";

/**
 * Check 6: compare with a confirmed answer by deep equality (R4.3). An equal value changes
 * nothing. A different value is a conflict, except a correction: a reply that replaces a
 * confirmed value flagged invalid, or a stated reply the model marked as an explicit correction.
 */
export function checkConflict(
  proposal: Proposal,
  state: FieldState | undefined,
  invalid: Session["invalid"],
): CheckResult<{ kind: ConflictKind }> {
  if (state?.status !== "confirmed") return { ok: true, kind: "none" };
  if (canonicalJson(state.value) === canonicalJson(proposal.value)) return { ok: true, kind: "unchanged" };
  if (proposal.origin === "reply" && Object.hasOwn(invalid, proposal.path)) return { ok: true, kind: "correction" };
  if (isExplicitCorrection(proposal)) return { ok: true, kind: "correction" };
  return { ok: true, kind: "conflict" };
}

/**
 * Check 7: a vague answer is marked `inferred`. It stays proposed and needs the person's
 * confirmation. `needsAssumption` is true when no assumption text came with it.
 */
export function checkVague(proposal: Proposal): CheckResult<{ vague: boolean; needsAssumption: boolean }> {
  if (proposal.certainty !== "inferred") return { ok: true, vague: false, needsAssumption: false };
  const has = typeof proposal.assumption === "string" && proposal.assumption.trim() !== "";
  return { ok: true, vague: true, needsAssumption: !has };
}

export interface ProposalVerdict {
  proposedOnly: boolean;
  conflict: ConflictKind;
  vague: boolean;
}

/** All checks in order for one proposal. Returns the first rejection, or what the checks found. */
export function checkProposal(
  proposal: Proposal,
  session: Session,
  schema: LoadedSchema,
  reply: string,
): CheckResult<ProposalVerdict> {
  const state = session.fields[proposal.path];
  const path = checkPathKnown(proposal, schema);
  if (!path.ok) return path;
  const value = checkValueValid(proposal, schema);
  if (!value.ok) return value;
  const quote = checkQuoteFound(proposal, reply, session.documents);
  if (!quote.ok) return quote;
  const doc = checkDocumentSource(proposal, state);
  if (!doc.ok) return doc;
  const conflict = checkConflict(proposal, state, session.invalid);
  if (!conflict.ok) return conflict;
  const vague = checkVague(proposal);
  if (!vague.ok) return vague;
  return { ok: true, proposedOnly: doc.proposedOnly, conflict: conflict.kind, vague: vague.vague };
}
