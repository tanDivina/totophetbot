import {
  createTurnGuard,
  resume,
  turnGuardOptionsFromEnv,
  type GuardDecision,
  type LoadedSchema,
  type TurnGuard,
} from "@totophetbot/skeleton";
import { API_ERROR_STATUS, type ApiError } from "./api.js";

// The turn guard for the model routes, used the way the tour-onboarding turn route uses it:
// a rate limit per client IP on every model request, and a turn limit counted from the session
// the browser sends. `MAX_TURNS` and `RATE_LIMIT_PER_MINUTE` are read from the environment (see
// docs/model-providers.md). The counters live in this server instance's memory, so on serverless
// hosting the rate limit is a brake on abuse and not an exact quota.

/** One guard for all model routes of this server instance. */
export const guard: TurnGuard = createTurnGuard(turnGuardOptionsFromEnv(process.env));

/** The first address in x-forwarded-for, which is the client when a trusted proxy set the header. */
export function clientKey(request: Request): string {
  const first = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first !== undefined && first !== "" ? first : "unknown";
}

const RATE_LIMITED: ApiError = {
  code: "rate-limited",
  message: "That is a lot of requests in a short time. Please wait a moment and try again.",
};

const TOO_MANY_TURNS: ApiError = {
  code: "too-many-turns",
  message:
    "This interview has reached the length we allow in one session. " +
    "Please review and export what you have, or start over.",
};

/** 429 with a friendly message, in the same `{ error: { code, message } }` shape as every failure. */
export function limited(decision: Exclude<GuardDecision, { ok: true }>): Response {
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (decision.reason === "rate-limited") headers["Retry-After"] = String(decision.retryAfterSeconds);
  const error = decision.reason === "rate-limited" ? RATE_LIMITED : TOO_MANY_TURNS;
  return Response.json({ error }, { status: API_ERROR_STATUS[error.code], headers });
}

/** Count this request against the client's rate limit. Returns the 429 response, or `null` when allowed. */
export function checkRate(request: Request, using: TurnGuard = guard): Response | null {
  const decision = using.checkRate(clientKey(request));
  return decision.ok ? null : limited(decision);
}

/**
 * Check the number of turns in the serialized session. A session that cannot be read is let
 * through here: the route answers it with `invalid-session` or `schema-mismatch`.
 */
export function checkTurns(session: string, schema: LoadedSchema, using: TurnGuard = guard): Response | null {
  let turns: number;
  try {
    turns = resume(session, schema).turns.length;
  } catch {
    return null;
  }
  const decision = using.checkTurns(turns);
  return decision.ok ? null : limited(decision);
}
