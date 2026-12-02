import { parseRules } from "../../../../src/sources/index.js";
import { checkRate } from "../../../../src/web/limits.js";
import { providerFromEnv } from "../../../../src/web/provider.js";
import { devpostSchema } from "../../../../src/web/schema.js";
import { INTERNAL_ERROR, failure, parseRulesParseBody, readJsonBody, success } from "../../../../src/web/server.js";

// POST { documents } -> { ok: true, requirements } | { ok: false }
//
// The one model step on the rules: a single tool call, then the code checks in parseRules (the
// quote must be in its document, the check must name a known field or fact). The model never
// sets a status. `ok: false` means the reply was not usable, and the app carries on without a
// checklist. The model provider and its keys come from environment variables only
// (createProviderFromEnv, see docs/model-providers.md). The turn guard limits requests per
// client IP. Nothing is stored or logged.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const limited = checkRate(request);
  if (limited) return limited;

  const body = await readJsonBody(request);
  if (!body.ok) return failure(body.error);
  const parsed = parseRulesParseBody(body.value);
  if (!parsed.ok) return failure(parsed.error);

  const made = providerFromEnv(process.env);
  if (!made.ok) return failure(made.error);

  try {
    const result = await parseRules(made.provider, parsed.value.documents, devpostSchema);
    return success(result);
  } catch (error) {
    console.error("rules/parse failed:", error instanceof Error ? error.name : "unknown error");
    return failure(INTERNAL_ERROR);
  }
}
