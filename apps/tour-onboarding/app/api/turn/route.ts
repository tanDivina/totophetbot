import { BedrockProvider } from "@totophetbot/skeleton";
import { tourSchema } from "../../../src/web/schema.js";
import { HTTP_STATUS, awsConfigFromEnv, parseTurnBody, runTurn, type TurnError } from "../../../src/web/turn.js";

// POST { session, reply } -> { session, couldNotRead, understood }
//
// The only server route. It stores nothing and logs no answer text. AWS credentials and the
// region come from environment variables only (see awsConfigFromEnv); the AWS SDK reads them
// through its standard credential chain, so no key is ever written in code.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function fail(error: TurnError): Response {
  return Response.json({ error }, { status: HTTP_STATUS[error.code], headers: NO_STORE });
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail({ code: "bad-request", message: "The body is not valid JSON." });
  }

  const parsed = parseTurnBody(body);
  if (!parsed.ok) return fail(parsed.error);

  const aws = awsConfigFromEnv(process.env);
  if (!aws.ok) return fail(aws.error);

  try {
    const provider = new BedrockProvider(aws.region === undefined ? {} : { region: aws.region });
    const outcome = await runTurn({
      schema: tourSchema,
      provider,
      session: parsed.session,
      reply: parsed.reply,
    });
    if (!outcome.ok) return fail(outcome.error);
    return Response.json(outcome.response, { headers: NO_STORE });
  } catch (error) {
    // Log the error class only. The message could echo a request.
    console.error("turn failed:", error instanceof Error ? error.name : "unknown error");
    return fail({ code: "internal", message: "The turn failed." });
  }
}
