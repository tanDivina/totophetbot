import {
  ExportError,
  SessionError,
  extract,
  recordReply,
  resume,
  serialize,
  type LoadedSchema,
  type ModelProvider,
  type Session,
} from "@totophetbot/skeleton";
import { readRepo, parseRepoUrl, readRulesText, readRulesUrl, type RulesRead } from "../sources/index.js";
import type { RepoRead, Result, SourceDocument } from "../sources/types.js";
import { generateStory } from "../story/index.js";
import {
  API_ERROR_STATUS,
  MAX_REPLY_CHARS,
  type ApiError,
  type DraftResponse,
  type ExtractResponse,
} from "./api.js";
import { isRecord, isSourceDocuments } from "./guards.js";
import { canonicalRepoUrl } from "./schema.js";
import { removeEmDashes } from "./story.js";

// The server side of the five routes, as plain functions the route files call. The server keeps
// nothing and writes no log line that carries answer text. Error messages name a problem, never
// a value from the request.

/** Largest request body. A session with a long repo and the rules is well under this. */
export const MAX_BODY_CHARS = 3_000_000;
export const MAX_URL_CHARS = 300;
export const MAX_RULES_TEXT_CHARS = 400_000;
export const MAX_RULES_DOCUMENTS = 100;

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: ApiError };

const bad = (message: string): { ok: false; error: ApiError } => ({
  ok: false,
  error: { code: "bad-request", message },
});

// ---------------------------------------------------------------- responses

const NO_STORE = { "Cache-Control": "no-store" };

/** A route error as JSON, with the status for its code. */
export function failure(error: ApiError): Response {
  return Response.json({ error }, { status: API_ERROR_STATUS[error.code], headers: NO_STORE });
}

/** Any data as JSON. A failed source read is data too: it carries `ok: false` with a 200 status. */
export function success(data: unknown): Response {
  return Response.json(data, { headers: NO_STORE });
}

export const INTERNAL_ERROR: ApiError = { code: "internal", message: "The request failed." };

// ---------------------------------------------------------------- request bodies

/** Read the request body as JSON, within the size limit. */
export async function readJsonBody(request: Request): Promise<Parsed<unknown>> {
  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return bad("The body could not be read.");
  }
  if (raw.length > MAX_BODY_CHARS) return bad("The request is too large.");
  try {
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch {
    return bad("The body is not valid JSON.");
  }
}

function objectBody(body: unknown, expected: string): Parsed<Record<string, unknown>> {
  return isRecord(body) ? { ok: true, value: body } : bad(`The body must be a JSON object with ${expected}.`);
}

/** The optional `repoUrl`: the link of the repo the session's schema was pinned to. */
function optionalRepoUrl(body: Record<string, unknown>): Parsed<string | undefined> {
  const repoUrl = body["repoUrl"];
  if (repoUrl === undefined || repoUrl === null) return { ok: true, value: undefined };
  if (typeof repoUrl !== "string" || repoUrl.length > MAX_URL_CHARS) return bad("repoUrl must be a GitHub repo link.");
  const canonical = canonicalRepoUrl(repoUrl);
  return canonical === undefined ? bad("repoUrl must be a GitHub repo link.") : { ok: true, value: canonical };
}

export function parseRepoBody(body: unknown): Parsed<{ repoUrl: string }> {
  const object = objectBody(body, "repoUrl");
  if (!object.ok) return object;
  const repoUrl = object.value["repoUrl"];
  if (typeof repoUrl !== "string" || repoUrl.trim() === "" || repoUrl.length > MAX_URL_CHARS) {
    return bad("repoUrl must be a link of at most 300 characters.");
  }
  return { ok: true, value: { repoUrl } };
}

export type RulesReadBody = { text: string } | { url: string };

export function parseRulesReadBody(body: unknown): Parsed<RulesReadBody> {
  const object = objectBody(body, "text or url");
  if (!object.ok) return object;
  const { text, url } = object.value;
  if (typeof text === "string" && url === undefined) {
    if (text.trim() === "") return bad("text must not be empty.");
    if (text.length > MAX_RULES_TEXT_CHARS) return bad("text is too long.");
    return { ok: true, value: { text } };
  }
  if (typeof url === "string" && text === undefined) {
    if (url.trim() === "" || url.length > MAX_URL_CHARS) return bad("url must be a link of at most 300 characters.");
    return { ok: true, value: { url } };
  }
  return bad("Send either text or url.");
}

export function parseRulesParseBody(body: unknown): Parsed<{ documents: SourceDocument[] }> {
  const object = objectBody(body, "documents");
  if (!object.ok) return object;
  const documents = object.value["documents"];
  if (!isSourceDocuments(documents) || documents.length === 0 || documents.length > MAX_RULES_DOCUMENTS) {
    return bad("documents must be a list of name and text pairs.");
  }
  const total = documents.reduce((sum, d) => sum + d.text.length, 0);
  if (total > MAX_RULES_TEXT_CHARS) return bad("The rules are too long.");
  return { ok: true, value: { documents: documents.map((d) => ({ name: d.name, text: d.text })) } };
}

export function parseExtractBody(body: unknown): Parsed<{ session: string; reply: string; repoUrl?: string }> {
  const object = objectBody(body, "session and reply");
  if (!object.ok) return object;
  const { session, reply } = object.value;
  if (typeof session !== "string" || session === "") return bad("session must be the serialized session.");
  if (typeof reply !== "string" || reply.trim() === "") return bad("reply must be a non-empty string.");
  if (reply.length > MAX_REPLY_CHARS) return bad(`reply is longer than ${MAX_REPLY_CHARS} characters.`);
  const repoUrl = optionalRepoUrl(object.value);
  if (!repoUrl.ok) return repoUrl;
  return { ok: true, value: repoUrl.value === undefined ? { session, reply } : { session, reply, repoUrl: repoUrl.value } };
}

export function parseDraftBody(body: unknown): Parsed<{ session: string; repoUrl?: string }> {
  const object = objectBody(body, "session");
  if (!object.ok) return object;
  const session = object.value["session"];
  if (typeof session !== "string" || session === "") return bad("session must be the serialized session.");
  const repoUrl = optionalRepoUrl(object.value);
  if (!repoUrl.ok) return repoUrl;
  return { ok: true, value: repoUrl.value === undefined ? { session } : { session, repoUrl: repoUrl.value } };
}

// ---------------------------------------------------------------- sources

/** Read a public repo. A bad link is a source failure (data), not a route error. */
export async function runRepoRead(repoUrl: string, fetchFn: typeof fetch): Promise<Result<RepoRead>> {
  const ref = parseRepoUrl(repoUrl);
  if (!ref.ok) return ref;
  return readRepo(ref.value, fetchFn);
}

/** Split pasted rules, or fetch a Devpost page. Only https pages on devpost.com are fetched. */
export async function runRulesRead(body: RulesReadBody, fetchFn: typeof fetch): Promise<Result<RulesRead>> {
  if ("text" in body) {
    const read = readRulesText(body.text);
    return read.documents.length > 0 ? { ok: true, value: read } : { ok: false, error: { kind: "network" } };
  }
  return readRulesUrl(body.url, fetchFn);
}

// ---------------------------------------------------------------- sessions

/** Turn an error from resuming a session into the route error. Messages name paths, never values. */
function sessionFailure(error: unknown): { ok: false; error: ApiError } {
  if (error instanceof SessionError) {
    if (error.code === "schema-mismatch") {
      return { ok: false, error: { code: "schema-mismatch", message: "The session was saved with a different schema." } };
    }
    return { ok: false, error: { code: "invalid-session", message: error.message } };
  }
  return { ok: false, error: INTERNAL_ERROR };
}

/** Framing added before the skeleton extractor's own instructions. */
export const EXTRACT_FRAMING = [
  "You help a hackathon builder write their Devpost submission. The interview is in English.",
  "The documents are files from the builder's own GitHub repo, and the hackathon rules.",
  "The rules describe the contest, not the project, so never propose an answer from the rules.",
  "Only the builder's own words and the repo files can fill an answer.",
].join(" ");

export interface RunExtractOptions {
  schema: LoadedSchema;
  provider: ModelProvider;
  /** The serialized session. Its latest turn must have begun and have no reply yet. */
  session: string;
  reply: string;
}

export type ExtractOutcome = { ok: true; response: ExtractResponse } | { ok: false; error: ApiError };

/**
 * Resume the session, store the reply on its pending turn, run the skeleton extractor, and
 * return the new session. The extractor checks every proposal in code, so the model cannot
 * write anything the skeleton would refuse.
 */
export async function runExtract(options: RunExtractOptions): Promise<ExtractOutcome> {
  const { schema, provider, reply } = options;

  let started: Session;
  try {
    started = recordReply(resume(options.session, schema), reply);
  } catch (error) {
    return sessionFailure(error);
  }

  // The extractor reports a failed model call and a malformed answer the same way. Watching the
  // provider tells them apart, so the person sees "try again later" instead of "rephrase".
  let providerFailed = false;
  const watched: ModelProvider = {
    callTool: async (request) => {
      const called = await provider.callTool(request);
      if (!called.ok && called.reason === "provider-error") providerFailed = true;
      return called;
    },
    complete: (request) => provider.complete(request),
  };

  try {
    const { session, result } = await extract({
      provider: watched,
      schema,
      session: started,
      reply,
      systemPrompt: EXTRACT_FRAMING,
    });
    if (providerFailed) {
      return {
        ok: false,
        error: {
          code: "model-unavailable",
          message: "The AI model could not be reached. Check the model credentials and access on the server.",
        },
      };
    }
    const understood = result.accepted.length + result.confirms.length + result.skips.length > 0;
    return { ok: true, response: { session: serialize(session), couldNotRead: result.malformed, understood } };
  } catch {
    return { ok: false, error: INTERNAL_ERROR };
  }
}

export interface RunDraftOptions {
  schema: LoadedSchema;
  provider: ModelProvider;
  /** The serialized session. It must be approved and unchanged since approval. */
  session: string;
}

export type DraftOutcome = { ok: true; draft: DraftResponse } | { ok: false; error: ApiError };

/**
 * Write the story draft. `generateStory` refuses unless the session is approved and its hash
 * still matches (R4.1). The em dash pass runs here, so the copy rule holds even if the model
 * ignores the prompt (R4.4). The draft is returned and never stored.
 */
export async function runDraft(options: RunDraftOptions): Promise<DraftOutcome> {
  let session: Session;
  try {
    session = resume(options.session, options.schema);
  } catch (error) {
    return sessionFailure(error);
  }

  try {
    const draft = await generateStory(options.provider, session, options.schema);
    const text = removeEmDashes(draft.text).trim();
    if (text === "") {
      return { ok: false, error: { code: "model-unavailable", message: "The AI model returned no text." } };
    }
    return { ok: true, draft: { text, recordHash: draft.recordHash } };
  } catch (error) {
    if (error instanceof ExportError) {
      if (error.code === "schema-mismatch") {
        return { ok: false, error: { code: "schema-mismatch", message: "The session was saved with a different schema." } };
      }
      return { ok: false, error: { code: "not-approved", message: "The record is not approved, or it changed after approval." } };
    }
    // The provider error never carries request text. Treat anything else the same way.
    return {
      ok: false,
      error: { code: "model-unavailable", message: "The AI model could not be reached. Check the model credentials and access on the server." },
    };
  }
}
