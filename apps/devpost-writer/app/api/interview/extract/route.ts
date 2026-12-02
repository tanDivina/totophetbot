import { checkRate, checkTurns } from "../../../../src/web/limits.js";
import { providerFromEnv } from "../../../../src/web/provider.js";
import { schemaForRepo } from "../../../../src/web/schema.js";
import {
  INTERNAL_ERROR,
  failure,
  parseExtractBody,
  readJsonBody,
  runExtract,
  success,
} from "../../../../src/web/server.js";

// POST { session, reply, repoUrl? } -> { session, couldNotRead, understood }
//
// Runs the skeleton extractor on one reply. The session passes through: it comes in as text and
// goes back as text, and nothing is stored. `repoUrl` names the repo the session's schema was
// pinned to (R2.3). The model provider and its keys come from environment variables only
// (createProviderFromEnv, see docs/model-providers.md). The turn guard limits requests per
// client IP and turns per session.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const limited = checkRate(request);
  if (limited) return limited;

  const body = await readJsonBody(request);
  if (!body.ok) return failure(body.error);
  const parsed = parseExtractBody(body.value);
  if (!parsed.ok) return failure(parsed.error);

  const schema = schemaForRepo(parsed.value.repoUrl);
  const tooLong = checkTurns(parsed.value.session, schema);
  if (tooLong) return tooLong;

  const made = providerFromEnv(process.env);
  if (!made.ok) return failure(made.error);

  try {
    const outcome = await runExtract({
      schema,
      provider: made.provider,
      session: parsed.value.session,
      reply: parsed.value.reply,
    });
    return outcome.ok ? success(outcome.response) : failure(outcome.error);
  } catch (error) {
    console.error("interview/extract failed:", error instanceof Error ? error.name : "unknown error");
    return failure(INTERNAL_ERROR);
  }
}
