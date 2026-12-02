import { INTERNAL_ERROR, failure, parseRulesReadBody, readJsonBody, runRulesRead, success } from "../../../../src/web/server.js";

// POST { text } or { url } -> { ok: true, value: { documents } } | { ok: false, error: { kind } }
//
// Splits pasted rules into sections, or fetches a rules page. Only https pages on devpost.com
// are fetched (see readRulesUrl), so this route cannot be used to fetch arbitrary addresses.
// Nothing is stored and nothing is logged.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const body = await readJsonBody(request);
  if (!body.ok) return failure(body.error);
  const parsed = parseRulesReadBody(body.value);
  if (!parsed.ok) return failure(parsed.error);

  try {
    return success(await runRulesRead(parsed.value, fetch));
  } catch (error) {
    console.error("rules/read failed:", error instanceof Error ? error.name : "unknown error");
    return failure(INTERNAL_ERROR);
  }
}
