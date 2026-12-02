import {
  SessionError,
  recordReply,
  resume,
  serialize,
  type LoadedSchema,
  type ModelProvider,
  type Session,
} from "@totophetbot/skeleton";
import { extractReply } from "../prompts/index.js";

// The one server operation of the app: read a reply, ask the model what it says, and give back
// the new session. Pure apart from the provider call, so tests drive it with the fake provider.
// The server keeps nothing. No function here logs, and no error message carries answer text.

/** Largest request the route accepts. A session with several tours is well under this. */
export const MAX_SESSION_CHARS = 1_000_000;
export const MAX_REPLY_CHARS = 4_000;

export type TurnErrorCode =
  | "bad-request"
  | "invalid-session"
  | "schema-mismatch"
  | "missing-credentials"
  | "model-unavailable"
  | "internal";

export interface TurnError {
  code: TurnErrorCode;
  /** English text for logs and API clients. Never contains answer text. */
  message: string;
}

/** The JSON the route returns on success. */
export interface TurnResponse {
  /** The new session, written with `serialize`. */
  session: string;
  /** The model output could not be used at all (provider failure or wrong shape). */
  couldNotRead: boolean;
  /** At least one value was stored, confirmed or skipped from this reply. */
  understood: boolean;
}

/** The JSON the route returns on failure. */
export interface TurnFailure {
  error: TurnError;
}

export const HTTP_STATUS: Record<TurnErrorCode, number> = {
  "bad-request": 400,
  "invalid-session": 422,
  "schema-mismatch": 409,
  "missing-credentials": 503,
  "model-unavailable": 502,
  internal: 500,
};

export type ParsedTurnBody = { ok: true; session: string; reply: string } | { ok: false; error: TurnError };

const badRequest = (message: string): ParsedTurnBody => ({ ok: false, error: { code: "bad-request", message } });

/** Check the request body: `{ session: string, reply: string }`, both within the size limits. */
export function parseTurnBody(body: unknown): ParsedTurnBody {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return badRequest("The body must be a JSON object with session and reply.");
  }
  const { session, reply } = body as Record<string, unknown>;
  if (typeof session !== "string" || session === "") return badRequest("session must be the serialized session.");
  if (session.length > MAX_SESSION_CHARS) return badRequest("session is too large.");
  if (typeof reply !== "string" || reply.trim() === "") return badRequest("reply must be a non-empty string.");
  if (reply.length > MAX_REPLY_CHARS) return badRequest(`reply is longer than ${MAX_REPLY_CHARS} characters.`);
  return { ok: true, session, reply };
}

export type AwsConfig =
  | { ok: true; region: string | undefined }
  | { ok: false; error: TurnError };

const MISSING_CREDENTIALS_MESSAGE =
  "AWS credentials are not set on the server. Set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY " +
  "(and AWS_SESSION_TOKEN for temporary keys), or AWS_BEARER_TOKEN_BEDROCK, in the server environment. " +
  "Set AWS_REGION to choose the Bedrock region (default us-east-1).";

const present = (value: string | undefined): value is string => value !== undefined && value.trim() !== "";

/**
 * Read the AWS settings from environment variables and nothing else. Credentials are never
 * passed in code: this only checks that a usable set exists, so the route can answer with a clear
 * error instead of a model call that fails. The SDK reads the same variables itself.
 */
export function awsConfigFromEnv(env: Readonly<Record<string, string | undefined>>): AwsConfig {
  const hasKeys = present(env["AWS_ACCESS_KEY_ID"]) && present(env["AWS_SECRET_ACCESS_KEY"]);
  const hasBearer = present(env["AWS_BEARER_TOKEN_BEDROCK"]);
  if (!hasKeys && !hasBearer) {
    return { ok: false, error: { code: "missing-credentials", message: MISSING_CREDENTIALS_MESSAGE } };
  }
  const region = [env["AWS_REGION"], env["AWS_DEFAULT_REGION"]].find(present)?.trim();
  return { ok: true, region };
}

export interface RunTurnOptions {
  schema: LoadedSchema;
  provider: ModelProvider;
  /** The serialized session. Its latest turn must have begun and have no reply yet. */
  session: string;
  reply: string;
}

export type TurnOutcome = { ok: true; response: TurnResponse } | { ok: false; error: TurnError };

/**
 * Resume the session, store the reply on its pending turn, run the extractor with this app's
 * prompt, and return the new session. The extractor checks every proposal in code, so the
 * model cannot write anything the skeleton would refuse.
 */
export async function runTurn(options: RunTurnOptions): Promise<TurnOutcome> {
  const { schema, provider, reply } = options;

  let started: Session;
  try {
    started = recordReply(resume(options.session, schema), reply);
  } catch (error) {
    if (error instanceof SessionError) {
      if (error.code === "schema-mismatch") {
        return { ok: false, error: { code: "schema-mismatch", message: "The session was saved with a different schema." } };
      }
      // SessionError messages name paths and statuses, never values.
      return { ok: false, error: { code: "invalid-session", message: error.message } };
    }
    return { ok: false, error: { code: "internal", message: "The session could not be read." } };
  }

  // The extractor reports a failed model call and a malformed answer the same way. Watching the
  // provider tells them apart, so the person sees "try again later" instead of "rephrase".
  let providerFailed = false;
  const watched: ModelProvider = {
    callTool: async (request) => {
      const called = await provider.callTool(request);
      if (!called.ok && called.reason === "provider-error") {
        providerFailed = true;
        // Provider messages carry a fixed label or the API's parameter error, never answer text.
        console.error("turn: provider error", called.detail ?? "");
      }
      return called;
    },
    complete: (request) => provider.complete(request),
  };

  const { session, result } = await extractReply({ provider: watched, schema, session: started, reply });
  if (providerFailed) {
    return {
      ok: false,
      error: {
        code: "model-unavailable",
        message: "The AI model could not be reached. Please try again in a moment.",
      },
    };
  }
  const understood = result.accepted.length + result.confirms.length + result.skips.length > 0;
  return {
    ok: true,
    response: { session: serialize(session), couldNotRead: result.malformed, understood },
  };
}
