import { fail, ok } from "./result.js";
import type { RepoRef, Result } from "./types.js";

const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;

/**
 * Turn what the person pasted into a canonical repo reference.
 * Accepts https://github.com/owner/repo with an optional `.git`, trailing slash, extra path
 * (for example /tree/main), `www.`, `http://` or no scheme. Anything else is `bad-url`.
 */
export function parseRepoUrl(input: string): Result<RepoRef> {
  const text = input.trim();
  if (text === "" || text.length > 300 || /\s/.test(text)) return fail({ kind: "bad-url" });

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return fail({ kind: "bad-url" });
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") return fail({ kind: "bad-url" });
  const host = url.hostname.toLowerCase();
  if (host !== "github.com" && host !== "www.github.com") return fail({ kind: "bad-url" });
  if (url.username !== "" || url.password !== "" || url.port !== "") return fail({ kind: "bad-url" });

  const segments = url.pathname.split("/").filter((s) => s !== "");
  const owner = segments[0];
  let repo = segments[1];
  if (owner === undefined || repo === undefined) return fail({ kind: "bad-url" });
  if (repo.endsWith(".git")) repo = repo.slice(0, -4);

  if (!OWNER.test(owner) || !REPO.test(repo) || repo === "." || repo === "..") {
    return fail({ kind: "bad-url" });
  }
  return ok({ owner, repo, url: `https://github.com/${owner}/${repo}` });
}
