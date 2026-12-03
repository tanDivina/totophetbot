/**
 * The extractor (design section 5). One `callTool` per reply. The model output is untrusted:
 * code checks every proposal in order, then applies only what passed, through session transitions.
 */

import type { ModelProvider } from "../providers/types.js";
import type { LoadedSchema } from "../schema/index.js";
import {
  answer,
  confirm,
  flagInvalid,
  propose,
  reopen,
  skip,
  type FieldPath,
  type Session,
  type Source,
} from "../session/index.js";
import { checkProposal, isExtraction } from "./checks.js";
import { addProposedItems } from "./items.js";
import { recordExtractionTool } from "./tool.js";
import type { AcceptedProposal, ExtractionResult, Proposal, Rejection } from "./types.js";

export interface ExtractOptions {
  provider: ModelProvider;
  schema: LoadedSchema;
  session: Session;
  /** The person's reply. */
  reply: string;
  /**
   * Optional framing an app adds before the built-in instructions, such as the interview language
   * or the kind of person being interviewed. The built-in rules always stay in the prompt and come
   * last. Without it, the system prompt is exactly the built-in text.
   */
  systemPrompt?: string;
}

export interface ExtractOutcome {
  session: Session;
  result: ExtractionResult;
}

const SYSTEM =
  "You read one reply from a person in an interview and any supplied documents. " +
  "Call record_extraction once. Use only the reply and the documents, never outside knowledge. " +
  "Copy each quote exactly. Leave a field out when unsure. " +
  "For a vague answer, propose a concrete value with certainty 'inferred' and state the assumption.";

function buildPrompt(session: Session, reply: string): string {
  const asked = session.turns[session.turns.length - 1]?.asked ?? [];
  const docs = session.documents.map((d, i) => `Document ${i} (${d.name}):\n${d.text}`).join("\n\n");
  return [
    `Language: ${session.language}`,
    `Fields asked this turn: ${asked.join(", ") || "none"}`,
    docs,
    `Reply:\n${reply}`,
  ]
    .filter((part) => part !== "")
    .join("\n\n");
}

function emptyResult(malformed: boolean): ExtractionResult {
  return { accepted: [], rejections: [], confirms: [], skips: [], unclear: [], malformed };
}

/**
 * Apply one proposal that passed every check. Returns undefined when the session does not hold the
 * field (an array item that is still missing after `addProposedItems`, for example a gap in the
 * indexes). The caller reports that as a rejection, because nothing was stored.
 */
function apply(
  session: Session,
  proposal: Proposal,
  turn: number,
): { session: Session; outcome: AcceptedProposal["outcome"] } | undefined {
  const state = Object.hasOwn(session.fields, proposal.path) ? session.fields[proposal.path] : undefined;
  if (state === undefined) return undefined;
  const source: Source = {
    kind: proposal.origin,
    turn: proposal.origin === "document" ? (proposal.documentIndex ?? 0) : turn,
    quote: proposal.quote,
  };
  if (state.status === "conflict") return { session, outcome: "conflict" };
  if (state.status === "confirmed") {
    const next = answer(session, proposal.path, proposal.value, source);
    if (next === session) return { session, outcome: "unchanged" };
    const now = next.fields[proposal.path];
    return { session: next, outcome: now?.status === "conflict" ? "conflict" : "confirmed" };
  }
  if (proposal.origin === "reply" && proposal.certainty === "stated") {
    return { session: answer(session, proposal.path, proposal.value, source), outcome: "confirmed" };
  }
  const base = state.status === "skipped" ? reopen(session, proposal.path) : session;
  const reason = proposal.origin === "document" ? "needs-confirmation" : "inferred";
  const assumption = proposal.assumption?.trim() ? proposal.assumption : undefined;
  return { session: propose(base, proposal.path, proposal.value, source, reason, assumption), outcome: "proposed" };
}

export async function extract(options: ExtractOptions): Promise<ExtractOutcome> {
  const { provider, schema, session: original, reply } = options;
  const framing = options.systemPrompt?.trim();
  const called = await provider.callTool({
    system: framing ? `${framing}\n\n${SYSTEM}` : SYSTEM,
    messages: [{ role: "user", content: buildPrompt(original, reply) }],
    tool: recordExtractionTool,
    temperature: 0,
  });
  if (!called.ok || !isExtraction(called.input)) return { session: original, result: emptyResult(true) };
  const extraction = called.input;

  const turn = Math.max(original.turns.length - 1, 0);
  const result = emptyResult(false);
  const rejections: Rejection[] = [];
  const invalidPaths: FieldPath[] = [];
  // Several items named in one reply: add the array items the proposals need (see items.ts), so
  // the proposals below land on fields the session holds and still go through every check.
  let session = addProposedItems(original, schema, extraction.proposals, reply);

  // A path the schema knows may not be in the session yet (an array item that was never added).
  // `skip()` and `flagInvalid()` throw for it, and a model remark about such a path must not fail
  // the turn. Fields are never removed from a session, so this stays true once it is true.
  const held = (path: FieldPath): boolean => schema.hasField(path) && Object.hasOwn(session.fields, path);

  for (const proposal of extraction.proposals) {
    const checked = checkProposal(proposal, session, schema, reply);
    if (!checked.ok) {
      rejections.push(checked.rejection);
      // Only flag a path the session holds. The rejection above is kept either way.
      if (checked.rejection.reason === "invalid-value" && held(proposal.path) && !invalidPaths.includes(proposal.path)) {
        invalidPaths.push(proposal.path);
      }
      continue;
    }
    const applied = apply(session, proposal, turn);
    if (applied === undefined) {
      // A valid proposal for an item the session does not hold: a gap, or past the cap.
      rejections.push({ path: proposal.path, reason: "unknown-path", proposal });
      continue;
    }
    session = applied.session;
    result.accepted.push({ proposal, outcome: applied.outcome });
  }

  if (invalidPaths.length > 0) session = flagInvalid(session, invalidPaths, "value");

  const asked = original.turns[original.turns.length - 1]?.asked ?? [];
  for (const path of extraction.confirms) {
    const before = original.fields[path];
    if (before?.status !== "proposed") {
      rejections.push({ path, reason: "not-proposed" });
    } else if (!asked.includes(path)) {
      rejections.push({ path, reason: "not-asked" });
    } else if (session.fields[path] === before) {
      session = confirm(session, path);
      result.confirms.push(path);
    } else {
      rejections.push({ path, reason: "not-proposed" });
    }
  }

  // `skip()` allows every status of a field the session holds, so no status check is needed.
  for (const path of extraction.skips) {
    if (!held(path)) continue;
    session = skip(session, path);
    result.skips.push(path);
  }
  result.unclear = extraction.unclear.filter(held);
  result.rejections = rejections;
  return { session, result };
}
