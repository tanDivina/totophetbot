import {
  SessionError,
  recordReply,
  resume,
  serialize,
  type LoadedSchema,
  type ModelProvider,
  type Session,
} from "@totophetbot/skeleton";
import { isIsoDate } from "../labels.js";
import { extractReply } from "../prompts/index.js";
import { MAX_REPLY_CHARS, MAX_SESSION_CHARS } from "./limits.js";

// The one server operation of the app: read a reply, ask the model what it says, and give back
// the new session. Pure apart from the provider call, so tests drive it with the fake provider.
// The server keeps nothing. No function here logs answer text, and no error message carries it.

export { MAX_REPLY_CHARS, MAX_SESSION_CHARS };

export type TurnErrorCode =
  | "bad-request"
  | "invalid-session"
  | "schema-mismatch"
  | "missing-credentials"
  | "model-unavailable"
  | "rate-limited"
  | "too-many-turns"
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
  "rate-limited": 429,
  "too-many-turns": 429,
  internal: 500,
};

export type ParsedTurnBody =
  | { ok: true; session: string; reply: string; today?: string }
  | { ok: false; error: TurnError };

const badRequest = (message: string): ParsedTurnBody => ({ ok: false, error: { code: "bad-request", message } });

/**
 * Check the request body: `{ session: string, reply: string, today?: string }`, within the size
 * limits. `today` is the device date as `YYYY-MM-DD`, used to read "hoy" and "ayer". A value that
 * is not a real date is dropped, and the prompt then tells the model not to guess a date.
 */
export function parseTurnBody(body: unknown): ParsedTurnBody {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return badRequest("The body must be a JSON object with session and reply.");
  }
  const { session, reply, today } = body as Record<string, unknown>;
  if (typeof session !== "string" || session === "") return badRequest("session must be the serialized session.");
  if (session.length > MAX_SESSION_CHARS) return badRequest("session is too large.");
  if (typeof reply !== "string" || reply.trim() === "") return badRequest("reply must be a non-empty string.");
  if (reply.length > MAX_REPLY_CHARS) return badRequest(`reply is longer than ${MAX_REPLY_CHARS} characters.`);
  if (typeof today === "string" && isIsoDate(today)) return { ok: true, session, reply, today };
  return { ok: true, session, reply };
}

export interface RunTurnOptions {
  schema: LoadedSchema;
  provider: ModelProvider;
  /** The serialized session. Its latest turn must have begun and have no reply yet. */
  session: string;
  reply: string;
  /** The device date, `YYYY-MM-DD`. Read from the clock by the caller, never here. */
  today?: string;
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
  // provider tells them apart, so the person sees "try again later" instead of "say it again".
  let providerFailed = false;
  const watched: ModelProvider = {
    callTool: async (request) => {
      const called = await provider.callTool(request);
      if (!called.ok && called.reason === "provider-error") {
        providerFailed = true;
        // A fixed label only. The provider's detail text is left out of the log on purpose.
        console.error("turn: provider error");
      }
      return called;
    },
    complete: (request) => provider.complete(request),
  };

  const { session, result } = await extractReply({
    provider: watched,
    schema,
    session: started,
    reply,
    ...(options.today === undefined ? {} : { today: options.today }),
  });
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
