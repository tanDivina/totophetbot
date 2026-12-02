import { osiStatus } from "./license.js";
import { fail, ok } from "./result.js";
import type { LicenseFile, RepoFacts, RepoRead, RepoRef, Result, SourceDocument } from "./types.js";

const API = "https://api.github.com";

/** Each document is cut at this many characters (design section 3). */
export const MAX_DOCUMENT_CHARS = 20_000;
/** At most this many .kiro files are read. The rest are listed in `facts.truncated`. */
export const MAX_KIRO_FILES = 30;
/** A .kiro file larger than this many bytes is not read. */
const MAX_KIRO_FILE_BYTES = 200_000;
const BATCH_SIZE = 5;

const MANIFEST_NAMES = ["package.json", "pyproject.toml", "Cargo.toml", "go.mod", "pom.xml"];
const BINARY_FILE = /\.(png|jpe?g|gif|webp|ico|bmp|pdf|zip|gz|tgz|mp3|mp4|mov|wav|woff2?|ttf|otf|eot)$/i;
const SHA = /^[0-9a-f]{40,64}$/i;

// Only these three folders of .kiro are read. `.kiro/settings` is skipped on purpose: an MCP
// config can hold tokens, and repo text goes on to the model.
const KIRO_GROUPS = ["steering", "hooks", "specs"] as const;

export interface ReadRepoOptions {
  /** Clock in milliseconds, used only to turn a `retry-after` header into a time. */
  now?: () => number;
}

interface Context {
  ref: RepoRef;
  fetchFn: typeof fetch;
  now: () => number;
  truncated: string[];
}

interface DirEntry {
  name: string;
  path: string;
  type: string;
  sha?: string;
}

// ---------------------------------------------------------------- http

function retryAfterTime(headers: Headers, now: () => number): string | undefined {
  const seconds = Number(headers.get("retry-after"));
  if (headers.get("retry-after") !== null && Number.isFinite(seconds) && seconds >= 0) {
    return new Date(now() + seconds * 1000).toISOString();
  }
  const reset = Number(headers.get("x-ratelimit-reset"));
  if (headers.get("x-ratelimit-reset") !== null && Number.isFinite(reset) && reset > 0) {
    return new Date(reset * 1000).toISOString();
  }
  return undefined;
}

function classifyFailure(response: Response, now: () => number): Result<never> {
  if (response.status === 404) return fail({ kind: "not-found-or-private" });
  const limited =
    response.status === 429 ||
    (response.status === 403 &&
      (response.headers.get("x-ratelimit-remaining") === "0" || response.headers.get("retry-after") !== null));
  if (limited) {
    const retryAfter = retryAfterTime(response.headers, now);
    return fail(retryAfter === undefined ? { kind: "rate-limited" } : { kind: "rate-limited", retryAfter });
  }
  return fail({ kind: "network" });
}

async function call(ctx: Context, path: string, raw: boolean): Promise<Result<string>> {
  let response: Response;
  try {
    response = await ctx.fetchFn(`${API}${path}`, {
      headers: {
        Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "totophetbot-devpost-writer",
      },
    });
  } catch {
    return fail({ kind: "network" });
  }
  if (!response.ok) return classifyFailure(response, ctx.now);
  try {
    return ok(await response.text());
  } catch {
    return fail({ kind: "network" });
  }
}

async function callJson(ctx: Context, path: string): Promise<Result<unknown>> {
  const text = await call(ctx, path, false);
  if (!text.ok) return text;
  try {
    return ok(JSON.parse(text.value) as unknown);
  } catch {
    return fail({ kind: "network" });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function contentsPath(ref: RepoRef, filePath: string): string {
  const encoded = filePath.split("/").map(encodeURIComponent).join("/");
  return `/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/contents/${encoded}`;
}

/** Read one file as text. A 404 means the file is gone, which is not an error: the value is `undefined`. */
async function readText(ctx: Context, filePath: string): Promise<Result<string | undefined>> {
  const result = await call(ctx, contentsPath(ctx.ref, filePath), true);
  if (!result.ok) {
    return result.error.kind === "not-found-or-private" ? ok(undefined) : result;
  }
  if (result.value.length > MAX_DOCUMENT_CHARS) {
    ctx.truncated.push(filePath);
    return ok(result.value.slice(0, MAX_DOCUMENT_CHARS));
  }
  return ok(result.value);
}

// ---------------------------------------------------------------- parsing

function parseDirListing(value: unknown): DirEntry[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const entries: DirEntry[] = [];
  for (const item of value as unknown[]) {
    if (!isRecord(item)) return undefined;
    const { name, path, type, sha } = item;
    if (typeof name !== "string" || typeof path !== "string" || typeof type !== "string") return undefined;
    entries.push(typeof sha === "string" ? { name, path, type, sha } : { name, path, type });
  }
  return entries;
}

function parseLicense(value: unknown): LicenseFile | undefined {
  if (!isRecord(value) || typeof value["path"] !== "string") return undefined;
  const file: LicenseFile = { path: value["path"] };
  const license = value["license"];
  const spdxId = isRecord(license) ? license["spdx_id"] : undefined;
  if (typeof spdxId === "string" && spdxId !== "" && spdxId !== "NOASSERTION") {
    file.spdxId = spdxId;
    const osi = osiStatus(spdxId);
    if (osi !== undefined) file.osiApproved = osi;
  }
  return file;
}

interface TreeFile {
  path: string;
  size?: number;
}

function parseTreeFiles(value: unknown): TreeFile[] | undefined {
  if (!isRecord(value) || !Array.isArray(value["tree"])) return undefined;
  const files: TreeFile[] = [];
  for (const item of value["tree"] as unknown[]) {
    if (!isRecord(item)) return undefined;
    if (typeof item["path"] !== "string" || typeof item["type"] !== "string") return undefined;
    if (item["type"] !== "blob") continue;
    files.push(typeof item["size"] === "number" ? { path: item["path"], size: item["size"] } : { path: item["path"] });
  }
  return files;
}

// ---------------------------------------------------------------- reader

function pickReadme(root: DirEntry[]): DirEntry | undefined {
  const candidates = root.filter((e) => e.type === "file" && /^readme(\.[a-z0-9]+)?$/i.test(e.name));
  return candidates.find((e) => e.name.toLowerCase() === "readme.md") ?? candidates[0];
}

function pickManifest(root: DirEntry[]): DirEntry | undefined {
  for (const name of MANIFEST_NAMES) {
    const found = root.find((e) => e.type === "file" && e.name === name);
    if (found) return found;
  }
  return undefined;
}

/**
 * Read a public repo through the GitHub REST API, with no token (R1.2).
 * Pass the real `fetch` from a server route, or a fixture fetch in tests.
 * Any failure other than "this optional file is not there" fails the whole read, so a
 * rate limit never turns into a false "no license file".
 */
export async function readRepo(
  ref: RepoRef,
  fetchFn: typeof fetch,
  options: ReadRepoOptions = {},
): Promise<Result<RepoRead>> {
  const ctx: Context = { ref, fetchFn, now: options.now ?? Date.now, truncated: [] };
  const base = `/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`;

  // 1. Repository record.
  const repoJson = await callJson(ctx, base);
  if (!repoJson.ok) return repoJson;
  const record = repoJson.value;
  if (!isRecord(record)) return fail({ kind: "network" });
  if (record["private"] === true) return fail({ kind: "not-found-or-private" });
  const defaultBranch = record["default_branch"];
  const createdAt = record["created_at"];
  if (typeof defaultBranch !== "string" || typeof createdAt !== "string") return fail({ kind: "network" });

  // 2. License. A 404 means the repo has no license file.
  const licenseJson = await callJson(ctx, `${base}/license`);
  let licenseFile: LicenseFile | undefined;
  if (licenseJson.ok) {
    licenseFile = parseLicense(licenseJson.value);
    if (licenseFile === undefined) return fail({ kind: "network" });
  } else if (licenseJson.error.kind !== "not-found-or-private") {
    return licenseJson;
  }

  // 3. Top-level listing. A 404 here is an empty repo.
  const rootJson = await callJson(ctx, `${base}/contents`);
  let root: DirEntry[] = [];
  if (rootJson.ok) {
    const parsed = parseDirListing(rootJson.value);
    if (parsed === undefined) return fail({ kind: "network" });
    root = parsed;
  } else if (rootJson.error.kind !== "not-found-or-private") {
    return rootJson;
  }

  const documents: SourceDocument[] = [];
  const addDocument = (name: string, text: string | undefined): void => {
    if (text !== undefined && text.trim() !== "") documents.push({ name, text });
  };

  // 4. README, license text, manifest.
  const readme = pickReadme(root);
  if (readme) {
    const text = await readText(ctx, readme.path);
    if (!text.ok) return text;
    addDocument(readme.path, text.value);
  }

  if (licenseFile) {
    const text = await readText(ctx, licenseFile.path);
    if (!text.ok) return text;
    addDocument(licenseFile.path, text.value);
  }

  let manifest: RepoFacts["manifest"];
  const manifestEntry = pickManifest(root);
  if (manifestEntry) {
    const text = await readText(ctx, manifestEntry.path);
    if (!text.ok) return text;
    if (text.value !== undefined) {
      manifest = { path: manifestEntry.path, text: text.value };
      addDocument(manifestEntry.path, text.value);
    }
  }

  // 5. .kiro: one recursive tree call on the folder's own sha, then the text files.
  const kiroEntry = root.find((e) => e.name === ".kiro" && e.type === "dir");
  const kiro: RepoFacts["kiro"] = { specs: [], steering: [], hooks: [] };
  const toRead: TreeFile[] = [];
  if (kiroEntry?.sha !== undefined && SHA.test(kiroEntry.sha)) {
    const treeJson = await callJson(ctx, `${base}/git/trees/${kiroEntry.sha}?recursive=1`);
    let files: TreeFile[] = [];
    if (treeJson.ok) {
      const parsed = parseTreeFiles(treeJson.value);
      if (parsed === undefined) return fail({ kind: "network" });
      files = parsed;
    } else if (treeJson.error.kind !== "not-found-or-private") {
      return treeJson;
    }

    const sorted = files
      .map((f) => ({ ...f, path: `.kiro/${f.path}` }))
      .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    for (const group of KIRO_GROUPS) {
      const prefix = `.kiro/${group}/`;
      for (const file of sorted) {
        if (!file.path.startsWith(prefix)) continue;
        kiro[group].push(file.path);
        if (BINARY_FILE.test(file.path)) continue;
        if (file.size !== undefined && file.size > MAX_KIRO_FILE_BYTES) {
          ctx.truncated.push(file.path);
          continue;
        }
        toRead.push(file);
      }
    }
  }

  const selected = toRead.slice(0, MAX_KIRO_FILES);
  for (const left of toRead.slice(MAX_KIRO_FILES)) ctx.truncated.push(left.path);

  for (let i = 0; i < selected.length; i += BATCH_SIZE) {
    const batch = selected.slice(i, i + BATCH_SIZE);
    const texts = await Promise.all(batch.map((file) => readText(ctx, file.path)));
    for (let j = 0; j < batch.length; j++) {
      const text = texts[j];
      const file = batch[j];
      if (text === undefined || file === undefined) continue;
      if (!text.ok) return text;
      addDocument(file.path, text.value);
    }
  }

  const facts: RepoFacts = {
    ref,
    isPublic: true,
    defaultBranch,
    createdAt,
    fileList: root.map((e) => e.name),
    ...(licenseFile ? { licenseFile } : {}),
    ...(manifest ? { manifest } : {}),
    hasKiroDir: kiroEntry !== undefined,
    kiro,
    truncated: ctx.truncated,
  };
  return ok({ facts, documents });
}
