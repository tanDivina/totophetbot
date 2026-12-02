import { propose, type Session } from "@totophetbot/skeleton";
import type { Requirement } from "../checklist/index.js";
import type { RepoFacts, SourceDocument } from "../sources/types.js";
import { isRecord, isRepoFacts, isRequirement, isStringList } from "./guards.js";

// What the sources screen leaves behind, and the small pure steps that turn a source read into
// session state. Nothing here calls the network or a model.

/** One line shown after the sources are read. */
export interface SourceMessage {
  tone: "ok" | "problem";
  text: string;
}

export type ChecklistState = "none" | "failed" | "ready";

/** The sources screen: what the person typed, and what was read. Saved next to the session. */
export interface SourcesState {
  repoUrlInput: string;
  rulesMode: "paste" | "url";
  rulesText: string;
  rulesUrl: string;
  /** Present when the repo was read. Facts feed the checklist only. They are not answers. */
  facts?: RepoFacts;
  /** Names of the session documents that hold the rules. The repo files are the other documents. */
  rulesDocNames: string[];
  requirements: Requirement[];
  checklist: ChecklistState;
  messages: SourceMessage[];
}

export const EMPTY_SOURCES: SourcesState = {
  repoUrlInput: "",
  rulesMode: "paste",
  rulesText: "",
  rulesUrl: "",
  rulesDocNames: [],
  requirements: [],
  checklist: "none",
  messages: [],
};

function isMessage(v: unknown): v is SourceMessage {
  return isRecord(v) && (v["tone"] === "ok" || v["tone"] === "problem") && typeof v["text"] === "string";
}

const text = (v: unknown): string => (typeof v === "string" ? v : "");

/** Read saved sources. Anything malformed falls back to its empty value, never an error. */
export function normalizeSources(raw: unknown): SourcesState {
  const o = isRecord(raw) ? raw : {};
  const requirements = Array.isArray(o["requirements"]) ? o["requirements"].filter(isRequirement) : [];
  const state: SourcesState = {
    repoUrlInput: text(o["repoUrlInput"]),
    rulesMode: o["rulesMode"] === "url" ? "url" : "paste",
    rulesText: text(o["rulesText"]),
    rulesUrl: text(o["rulesUrl"]),
    rulesDocNames: isStringList(o["rulesDocNames"]) ? o["rulesDocNames"] : [],
    requirements,
    checklist: requirements.length > 0 ? "ready" : o["checklist"] === "failed" ? "failed" : "none",
    messages: Array.isArray(o["messages"]) ? o["messages"].filter(isMessage) : [],
  };
  if (isRepoFacts(o["facts"])) state.facts = o["facts"];
  return state;
}

/** What the person is working on after the draft step. Saved next to the session. */
export interface DraftState {
  text: string;
  /** Hash of the approved record the draft was written from. */
  recordHash: string;
  /** Keys of flags the person chose to keep (see `flagKey`). */
  acknowledged: string[];
  /** The person changed the text after it was written. */
  edited: boolean;
}

export function normalizeDraft(raw: unknown): DraftState | null {
  if (!isRecord(raw) || typeof raw["text"] !== "string" || typeof raw["recordHash"] !== "string") return null;
  return {
    text: raw["text"],
    recordHash: raw["recordHash"],
    acknowledged: isStringList(raw["acknowledged"]) ? [...new Set(raw["acknowledged"])] : [],
    edited: raw["edited"] === true,
  };
}

/**
 * The draft that belongs to this session: only while the session is approved with the same
 * content hash the draft was written from. Any change to the record makes an older draft stale.
 */
export function currentDraft(session: Session | null, draft: DraftState | null): DraftState | null {
  if (session === null || draft === null) return null;
  const approval = session.approval;
  return session.step === "approved" && approval !== undefined && approval.hash === draft.recordHash ? draft : null;
}

// ---------------------------------------------------------------- documents

/** True for a rules document. `readRulesText` names them `rules` or `rules: <heading>`. */
export function isRulesDocumentName(name: string): boolean {
  return name === "rules" || name.startsWith("rules: ");
}

/** The session documents that hold the rules, by the names saved with the sources. */
export function rulesDocuments(session: Session, names: readonly string[]): SourceDocument[] {
  return session.documents.filter((d) => names.includes(d.name));
}

/** The session documents that came from the repo. */
export function repoDocuments(session: Session, rulesNames: readonly string[]): SourceDocument[] {
  return session.documents.filter((d) => !rulesNames.includes(d.name));
}

// ---------------------------------------------------------------- proposals

/**
 * Propose the repo link the person typed on the sources screen. It is a `proposed` value, so
 * the person still confirms it in the interview. `canonical` must satisfy the pinned schema.
 */
export function proposeRepoUrl(session: Session, typed: string, canonical: string): Session {
  return propose(
    session,
    "/repoUrl",
    canonical,
    { kind: "reply", turn: 0, quote: typed.trim() },
    "inferred",
    "You gave this link on the first screen.",
  );
}

/**
 * Keep only what the sources said. `after` is the session the extractor returned for a
 * pre-fill call. From it, take the fields that were empty in `before` and are now `proposed`
 * from a document that is not part of the rules (the rules are about the contest, not about
 * the project). Everything else the model did is dropped, so a pre-fill can never store an
 * answer or a skip. The result goes through the skeleton `propose` transition.
 */
export function keepDocumentProposals(before: Session, after: Session, rulesNames: readonly string[] = []): Session {
  let result = before;
  for (const [path, state] of Object.entries(after.fields)) {
    if (state.status !== "proposed" || state.source.kind !== "document") continue;
    if (before.fields[path]?.status !== "empty") continue;
    const documentName = before.documents[state.source.turn]?.name;
    if (documentName === undefined || rulesNames.includes(documentName)) continue;
    result = propose(result, path, state.value, state.source, state.reason, state.assumption);
  }
  return result;
}

/** How many fields are waiting for the person to confirm. */
export function countProposed(session: Session): number {
  return Object.values(session.fields).filter((s) => s.status === "proposed").length;
}
