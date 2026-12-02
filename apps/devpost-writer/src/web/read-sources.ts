import { beginTurn, checkRecord, createSession, serialize, resume, type LoadedSchema, type Session } from "@totophetbot/skeleton";
import {
  RULES_PARSE_FAILED,
  describeRulesError,
  describeSourceError,
  readRulesText,
} from "../sources/index.js";
import type { RepoRead, SourceDocument } from "../sources/types.js";
import { postExtract, postRepoRead, postRulesParse, postRulesRead, type FetchLike } from "./api.js";
import { COPY, apiErrorText } from "./copy.js";
import { EMPTY_FLOW, type Flow } from "./flow.js";
import { schemaForRepo } from "./schema.js";
import {
  EMPTY_SOURCES,
  countProposed,
  keepDocumentProposals,
  proposeRepoUrl,
  type SourceMessage,
  type SourcesState,
} from "./sources.js";

// The sources screen as one function: read the repo and the rules through the routes, build the
// session, and pre-fill it from the repo files. Every step that fails becomes one plain message,
// and the interview carries on without that source (R1.4). The fetch function is passed in, so
// tests need no network.

export interface ReadSourcesInput {
  repoUrl: string;
  rules: { mode: "paste"; text: string } | { mode: "url"; url: string };
}

export interface ReadSourcesOutput {
  session: Session;
  schema: LoadedSchema;
  sources: SourcesState;
  flow: Flow;
}

/** The pre-fill call carries this as its reply. It is never stored: only document proposals are kept. */
export const PREFILL_REPLY = "I have not answered yet. Propose answers from the repo files only.";

const ok = (text: string): SourceMessage => ({ tone: "ok", text });
const problem = (text: string): SourceMessage => ({ tone: "problem", text });

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** One sentence on what was read from the repo. Names counts and file kinds, never file text. */
export function describeRepoRead(read: RepoRead): string {
  const { facts, documents } = read;
  const found: string[] = [];
  if (documents.some((d) => /^readme/i.test(d.name))) found.push("a README");
  if (facts.licenseFile !== undefined) found.push("a license file");
  if (facts.manifest !== undefined) found.push(`a manifest (${facts.manifest.path})`);
  const kiro = facts.kiro.specs.length + facts.kiro.steering.length + facts.kiro.hooks.length;
  if (kiro > 0) found.push(plural(kiro, "Kiro file", "Kiro files"));
  const list = found.length > 0 ? ` Found ${found.join(", ")}.` : " I found no README, license or Kiro files.";
  const cut =
    facts.truncated.length > 0
      ? ` ${plural(facts.truncated.length, "file was", "files were")} cut short or left out because of size.`
      : "";
  return `Read ${facts.ref.url}.${list}${cut}`;
}

/** The fixed answer to "which of these were read": counts for the sources screen. */
function describeRulesRead(documents: readonly SourceDocument[]): string {
  return `Read the rules: ${plural(documents.length, "section", "sections")}.`;
}

/**
 * Read the sources and build the session. Never throws: a failure of one step is a message.
 * With both inputs blank it makes no calls and gives an empty session with the plain schema.
 */
export async function readSources(fetchFn: FetchLike, input: ReadSourcesInput): Promise<ReadSourcesOutput> {
  const messages: SourceMessage[] = [];
  const repoUrlInput = input.repoUrl.trim();

  // ---- repo
  let repo: RepoRead | undefined;
  if (repoUrlInput !== "") {
    const called = await postRepoRead(fetchFn, repoUrlInput);
    if (!called.ok) messages.push(problem(COPY.repoReadFailedServer));
    else if (!called.value.ok) messages.push(problem(describeSourceError(called.value.error)));
    else {
      repo = called.value.value;
      messages.push(ok(describeRepoRead(repo)));
    }
  }

  // ---- rules
  let rulesDocs: SourceDocument[] = [];
  if (input.rules.mode === "paste") {
    if (input.rules.text.trim() !== "") {
      rulesDocs = readRulesText(input.rules.text).documents;
      if (rulesDocs.length === 0) messages.push(problem(COPY.rulesEmpty));
    }
  } else if (input.rules.url.trim() !== "") {
    const called = await postRulesRead(fetchFn, { url: input.rules.url.trim() });
    if (!called.ok) messages.push(problem(COPY.rulesReadFailedServer));
    else if (!called.value.ok) messages.push(problem(describeRulesError(called.value.error)));
    else rulesDocs = called.value.value.documents;
  }
  if (rulesDocs.length > 0) messages.push(ok(describeRulesRead(rulesDocs)));

  // ---- checklist: the one model step on the rules
  let requirements: SourcesState["requirements"] = [];
  let checklist: SourcesState["checklist"] = "none";
  if (rulesDocs.length > 0) {
    const called = await postRulesParse(fetchFn, rulesDocs);
    if (!called.ok) {
      checklist = "failed";
      messages.push(problem(called.code === "missing-credentials" ? COPY.checklistNoCredentials : COPY.checklistModelFailed));
    } else if (called.value === null) {
      checklist = "failed";
      messages.push(problem(RULES_PARSE_FAILED));
    } else {
      requirements = called.value;
      checklist = "ready";
      messages.push(ok(`Found ${plural(requirements.length, "requirement", "requirements")} for the checklist.`));
    }
  }

  // ---- session
  const schema = schemaForRepo(repo?.facts.ref.url);
  let session: Session = createSession(schema, {
    language: "en",
    documents: [...(repo?.documents ?? []), ...rulesDocs],
  });
  if (repo !== undefined) session = proposeRepoUrl(session, repoUrlInput, repo.facts.ref.url);
  const rulesDocNames = rulesDocs.map((d) => d.name);

  // ---- pre-fill from the repo files (never from the rules)
  if (repo !== undefined && repo.documents.length > 0) {
    const prefilled = await prefill(fetchFn, session, schema, rulesDocNames, repo.facts.ref.url);
    messages.push(prefilled.message);
    session = prefilled.session;
  }

  const sources: SourcesState = {
    ...EMPTY_SOURCES,
    repoUrlInput: input.repoUrl,
    rulesMode: input.rules.mode,
    rulesText: input.rules.mode === "paste" ? input.rules.text : "",
    rulesUrl: input.rules.mode === "url" ? input.rules.url : "",
    rulesDocNames,
    requirements,
    checklist,
    messages,
  };
  if (repo !== undefined) sources.facts = repo.facts;

  return { session: checkRecord(session, schema), schema, sources, flow: EMPTY_FLOW };
}

async function prefill(
  fetchFn: FetchLike,
  session: Session,
  schema: LoadedSchema,
  rulesDocNames: readonly string[],
  repoUrl: string,
): Promise<{ session: Session; message: SourceMessage }> {
  const started = beginTurn(session, []);
  const called = await postExtract(fetchFn, { session: serialize(started), reply: PREFILL_REPLY, repoUrl });
  if (!called.ok) {
    const text = called.code === "missing-credentials" ? apiErrorText(called.code) : COPY.prefillModelFailed;
    return { session, message: problem(text) };
  }
  if (called.value.couldNotRead) return { session, message: problem(COPY.prefillModelFailed) };

  let after: Session;
  try {
    after = resume(called.value.session, schema);
  } catch {
    return { session, message: problem(COPY.prefillModelFailed) };
  }
  const merged = keepDocumentProposals(session, after, rulesDocNames);
  const found = countProposed(merged) - countProposed(session);
  if (found <= 0) return { session: merged, message: ok(COPY.prefillNothing) };
  return {
    session: merged,
    message: ok(`I found ${plural(found, "answer", "answers")} in your repo. You confirm each one in the interview.`),
  };
}
