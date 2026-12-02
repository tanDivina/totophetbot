import { checkRate } from "../../../src/web/limits.js";
import { providerFromEnv } from "../../../src/web/provider.js";
import { schemaForRepo } from "../../../src/web/schema.js";
import { INTERNAL_ERROR, failure, parseDraftBody, readJsonBody, runDraft, success } from "../../../src/web/server.js";

// POST { session, repoUrl? } -> { draft: { text, recordHash } }
//
// Writes the story draft. It refuses unless the session is approved and unchanged since
// approval (R4.1). The model sees the approved record only. The draft is returned and never
// stored. The claim check runs in the browser, and again before the Markdown export.
// The model provider and its keys come from environment variables only (createProviderFromEnv,
// see docs/model-providers.md). The turn guard limits requests per client IP.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const limited = checkRate(request);
  if (limited) return limited;

  const body = await readJsonBody(request);
  if (!body.ok) return failure(body.error);
  const parsed = parseDraftBody(body.value);
  if (!parsed.ok) return failure(parsed.error);

  const made = providerFromEnv(process.env);
  if (!made.ok) return failure(made.error);

  try {
    const outcome = await runDraft({
      schema: schemaForRepo(parsed.value.repoUrl),
      provider: made.provider,
      session: parsed.value.session,
    });
    return outcome.ok ? success({ draft: outcome.draft }) : failure(outcome.error);
  } catch (error) {
    console.error("draft failed:", error instanceof Error ? error.name : "unknown error");
    return failure(INTERNAL_ERROR);
  }
}
