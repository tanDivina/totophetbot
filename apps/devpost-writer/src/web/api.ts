import type { Requirement } from "../checklist/index.js";
import type { RulesRead } from "../sources/index.js";
import type { RepoRead, Result, SourceDocument } from "../sources/types.js";
import { isRecord, isRepoRead, isRequirementList, isSourceDocuments, isSourceError } from "./guards.js";

// Client side of the five server routes (design section 6). The fetch function is passed in, so
// tests need no network. Nothing here logs.

export const ROUTES = {
  githubRead: "/api/github/read",
  rulesRead: "/api/rules/read",
  rulesParse: "/api/rules/parse",
  extract: "/api/interview/extract",
  draft: "/api/draft",
} as const;

/** Longest reply the extract route accepts. */
export const MAX_REPLY_CHARS = 4_000;

export type ServerErrorCode =
  | "bad-request"
  | "invalid-session"
  | "schema-mismatch"
  | "not-approved"
  | "missing-credentials"
  | "model-unavailable"
  | "rate-limited"
  | "too-many-turns"
  | "internal";

/** HTTP status for each error code the routes send. */
export const API_ERROR_STATUS: Record<ServerErrorCode, number> = {
  "bad-request": 400,
  "invalid-session": 422,
  "schema-mismatch": 409,
  "not-approved": 409,
  "missing-credentials": 503,
  "model-unavailable": 502,
  "rate-limited": 429,
  "too-many-turns": 429,
  internal: 500,
};

export type ApiErrorCode = ServerErrorCode | "network";

/** The JSON a route sends when it fails. `message` is English text for logs and API clients. */
export interface ApiError {
  code: ServerErrorCode;
  message: string;
}

/** The slice of `fetch` this module uses. */
export type FetchLike = (
  input: string,
  init: { method: "POST"; headers: Record<string, string>; body: string },
) => Promise<{ json(): Promise<unknown> }>;

export type Called<T> = { ok: true; value: T } | { ok: false; code: ApiErrorCode };

const isErrorCode = (v: unknown): v is ServerErrorCode => typeof v === "string" && Object.hasOwn(API_ERROR_STATUS, v);

type Posted = { ok: true; json: unknown } | { ok: false; code: ApiErrorCode };

/**
 * Post JSON and read the reply. A route error is `{ error: { code, message } }`. A failed source
 * read is `{ ok: false, error: { kind } }` with a 200 status, and passes through as data.
 */
async function post(fetchFn: FetchLike, route: string, body: unknown): Promise<Posted> {
  let json: unknown;
  try {
    const response = await fetchFn(route, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    json = await response.json();
  } catch (error) {
    // A fetch failure is a network error. A body that is not JSON is a server fault.
    return { ok: false, code: error instanceof SyntaxError ? "internal" : "network" };
  }
  const error = isRecord(json) ? json["error"] : undefined;
  if (isRecord(error) && Object.hasOwn(error, "code")) {
    return { ok: false, code: isErrorCode(error["code"]) ? error["code"] : "internal" };
  }
  return { ok: true, json };
}

/** Read `{ ok: true, value }` or `{ ok: false, error: SourceError }`. Anything else is `undefined`. */
export function readSourceResult<T>(json: unknown, readValue: (v: unknown) => T | undefined): Result<T> | undefined {
  if (!isRecord(json)) return undefined;
  if (json["ok"] === true) {
    const value = readValue(json["value"]);
    return value === undefined ? undefined : { ok: true, value };
  }
  const error = json["error"];
  if (json["ok"] === false && isSourceError(error)) return { ok: false, error };
  return undefined;
}

const readRules = (v: unknown): RulesRead | undefined =>
  isRecord(v) && isSourceDocuments(v["documents"]) ? { documents: v["documents"] } : undefined;

/** Read a public GitHub repo. A source failure (private, rate limited) comes back as data. */
export async function postRepoRead(fetchFn: FetchLike, repoUrl: string): Promise<Called<Result<RepoRead>>> {
  const sent = await post(fetchFn, ROUTES.githubRead, { repoUrl });
  if (!sent.ok) return sent;
  const result = readSourceResult(sent.json, (v) => (isRepoRead(v) ? v : undefined));
  return result === undefined ? { ok: false, code: "internal" } : { ok: true, value: result };
}

/** Split pasted rules text, or fetch a Devpost page, into rules documents. */
export async function postRulesRead(
  fetchFn: FetchLike,
  body: { text: string } | { url: string },
): Promise<Called<Result<RulesRead>>> {
  const sent = await post(fetchFn, ROUTES.rulesRead, body);
  if (!sent.ok) return sent;
  const result = readSourceResult(sent.json, readRules);
  return result === undefined ? { ok: false, code: "internal" } : { ok: true, value: result };
}

/** Turn the rules documents into requirements. `null` means the model reply was not usable. */
export async function postRulesParse(
  fetchFn: FetchLike,
  documents: readonly SourceDocument[],
): Promise<Called<Requirement[] | null>> {
  const sent = await post(fetchFn, ROUTES.rulesParse, { documents });
  if (!sent.ok) return sent;
  const json = sent.json;
  if (isRecord(json) && json["ok"] === true && isRequirementList(json["requirements"])) {
    return { ok: true, value: json["requirements"] };
  }
  if (isRecord(json) && json["ok"] === false) return { ok: true, value: null };
  return { ok: false, code: "internal" };
}

/** The JSON the extract route returns on success. */
export interface ExtractResponse {
  /** The new session, written with `serialize`. */
  session: string;
  /** The model output could not be used at all. */
  couldNotRead: boolean;
  /** At least one value was stored, confirmed or skipped from this reply. */
  understood: boolean;
}

export function readExtractResponse(json: unknown): ExtractResponse | undefined {
  if (!isRecord(json) || typeof json["session"] !== "string") return undefined;
  return { session: json["session"], couldNotRead: json["couldNotRead"] === true, understood: json["understood"] === true };
}

/** Send a reply. `repoUrl` selects the schema the session was made with. */
export async function postExtract(
  fetchFn: FetchLike,
  body: { session: string; reply: string; repoUrl?: string },
): Promise<Called<ExtractResponse>> {
  const sent = await post(fetchFn, ROUTES.extract, body);
  if (!sent.ok) return sent;
  const response = readExtractResponse(sent.json);
  return response === undefined ? { ok: false, code: "internal" } : { ok: true, value: response };
}

export interface DraftResponse {
  text: string;
  /** Hash of the approved record the draft was written from. */
  recordHash: string;
}

export function readDraftResponse(json: unknown): DraftResponse | undefined {
  if (!isRecord(json)) return undefined;
  const draft = json["draft"];
  if (!isRecord(draft) || typeof draft["text"] !== "string" || typeof draft["recordHash"] !== "string") return undefined;
  return { text: draft["text"], recordHash: draft["recordHash"] };
}

/** Ask for the story draft. The server refuses unless the session is approved and unchanged. */
export async function postDraft(
  fetchFn: FetchLike,
  body: { session: string; repoUrl?: string },
): Promise<Called<DraftResponse>> {
  const sent = await post(fetchFn, ROUTES.draft, body);
  if (!sent.ok) return sent;
  const draft = readDraftResponse(sent.json);
  return draft === undefined ? { ok: false, code: "internal" } : { ok: true, value: draft };
}
