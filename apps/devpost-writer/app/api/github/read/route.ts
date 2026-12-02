import { INTERNAL_ERROR, failure, parseRepoBody, readJsonBody, runRepoRead, success } from "../../../../src/web/server.js";

// POST { repoUrl } -> { ok: true, value: { facts, documents } } | { ok: false, error: { kind } }
//
// Reads a public GitHub repo with no token. A private repo, a rate limit or a bad link is data
// (status 200, `ok: false`), so the sources screen can say it in plain words. Nothing is stored
// and nothing is logged.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const body = await readJsonBody(request);
  if (!body.ok) return failure(body.error);
  const parsed = parseRepoBody(body.value);
  if (!parsed.ok) return failure(parsed.error);

  try {
    return success(await runRepoRead(parsed.value.repoUrl, fetch));
  } catch (error) {
    // Log the error class only. The message could echo a request.
    console.error("github/read failed:", error instanceof Error ? error.name : "unknown error");
    return failure(INTERNAL_ERROR);
  }
}
