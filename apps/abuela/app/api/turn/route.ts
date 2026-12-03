import {
  SessionError,
  ProviderConfigError,
  createProviderFromEnv,
  createTurnGuard,
  resume,
  turnGuardOptionsFromEnv,
  type GuardDecision,
  type ModelProvider,
} from "@totophetbot/skeleton";
import { abuelaSchema } from "../../../src/web/schema.js";
import { HTTP_STATUS, parseTurnBody, runTurn, type TurnError } from "../../../src/web/turn.js";

// POST { session, reply } -> { session, couldNotRead, understood }
//
// The only server route. It stores nothing and logs no answer text. The model provider and its
// key come from environment variables only (see createProviderFromEnv in the skeleton and
// docs/model-providers.md), so no key is ever written in code. A turn guard limits requests per
// client IP (RATE_LIMIT_PER_MINUTE) and turns per session (MAX_TURNS). Its counters live in this
// server instance's memory.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

const guard = createTurnGuard(turnGuardOptionsFromEnv(process.env));

function fail(error: TurnError): Response {
  return Response.json({ error }, { status: HTTP_STATUS[error.code], headers: NO_STORE });
}

/** The first address in x-forwarded-for, which is the client when a trusted proxy set the header. */
function clientKey(request: Request): string {
  const first = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first !== undefined && first !== "" ? first : "unknown";
}

/** 429 with a friendly message. The same `{ error: { code, message } }` shape as every other failure. */
function limited(decision: Exclude<GuardDecision, { ok: true }>): Response {
  if (decision.reason === "rate-limited") {
    return Response.json(
      {
        error: {
          code: "rate-limited",
          message: "That is a lot of messages in a short time. Please wait a moment and try again.",
        },
      },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(decision.retryAfterSeconds) } },
    );
  }
  return Response.json(
    {
      error: {
        code: "too-many-turns",
        message:
          "This interview has reached the length we allow in one session. " +
          "Please review and export what you have, or start a new one.",
      },
    },
    { status: 429, headers: NO_STORE },
  );
}

export async function POST(request: Request): Promise<Response> {
  const rate = guard.checkRate(clientKey(request));
  if (!rate.ok) return limited(rate);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail({ code: "bad-request", message: "The body is not valid JSON." });
  }

  const parsed = parseTurnBody(body);
  if (!parsed.ok) return fail(parsed.error);

  // Count the turns from the session itself. A session that cannot be read is left for runTurn,
  // which answers with invalid-session or schema-mismatch.
  let turns: number | undefined;
  try {
    turns = resume(parsed.session, abuelaSchema).turns.length;
  } catch {
    turns = undefined;
  }
  if (turns !== undefined) {
    const allowed = guard.checkTurns(turns);
    if (!allowed.ok) return limited(allowed);
  }

  let provider: ModelProvider;
  try {
    provider = createProviderFromEnv(process.env);
  } catch (error) {
    if (error instanceof ProviderConfigError) {
      // The message names the variable to set and never holds a value.
      return fail({
        code: error.code === "missing-credentials" ? "missing-credentials" : "internal",
        message: error.message,
      });
    }
    console.error("turn failed:", error instanceof Error ? error.name : "unknown error");
    return fail({ code: "internal", message: "The turn failed." });
  }

  try {
    const outcome = await runTurn({
      schema: abuelaSchema,
      provider,
      session: parsed.session,
      reply: parsed.reply,
    });
    if (!outcome.ok) return fail(outcome.error);
    return Response.json(outcome.response, { headers: NO_STORE });
  } catch (error) {
    // Log the error class only. The message could echo a request. A SessionError message names
    // paths and statuses, never values, so it is logged too.
    console.error(
      "turn failed:",
      error instanceof Error ? error.name : "unknown error",
      error instanceof SessionError ? error.message : "",
    );
    return fail({ code: "internal", message: "The turn failed." });
  }
}
