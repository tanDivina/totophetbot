// One-off generator for the recorded GitHub API fixtures of this repository.
// Reads real local files only. No network. Never reads .env* files or secrets.
//
// Run from the repo root:  node apps/devpost-writer/samples/build-fixtures.mjs
//
// Output in apps/devpost-writer/samples/fixtures/ (shaped like the GitHub REST responses
// that apps/devpost-writer/src/sources/github.ts expects):
//   repo.json          GET /repos/{owner}/{repo}
//   license.json       GET /repos/{owner}/{repo}/license
//   contents-root.json GET /repos/{owner}/{repo}/contents
//   tree-kiro.json     GET /repos/{owner}/{repo}/git/trees/{kiro sha}?recursive=1
//   files.json         raw text by path, for GET /repos/{owner}/{repo}/contents/{path}
//   file-list.json     every tracked-style file path (fs walk), for the story context

import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..", "..");
const outDir = join(here, "fixtures");

export const OWNER = "totophetbot";
export const REPO = "tot-op-het-bot";
const CREATED_AT = "2026-10-20T09:00:00Z";
const DEFAULT_BRANCH = "main";

const SKIP_DIRS = new Set(["node_modules", ".git", ".next", ".vercel", "dist", "coverage", ".kirocrew-work"]);
// Never read or list secrets.
const isSecret = (name) => /^\.env(\.|$)/i.test(name) || /\.(pem|key)$/i.test(name) || name === ".npmrc";
const BINARY = /\.(png|jpe?g|gif|webp|ico|pdf|zip|gz|mp3|mp4|mov|woff2?|ttf|otf)$/i;

const gitSha = (text) =>
  createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0`).update(text).digest("hex");
const fakeDirSha = (path) => createHash("sha1").update(`tree ${path}`).digest("hex");
const toPosix = (p) => p.split(sep).join("/");

/** Walk the repo like `git ls-files`: skip heavy folders and secrets. Sorted, posix paths. */
function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (isSecret(entry.name) || entry.name === ".git") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(full, out);
    } else if (entry.isFile()) {
      out.push(toPosix(relative(root, full)));
    }
  }
  return out.sort();
}

const readText = (path) => readFileSync(join(root, path), "utf8");

const allFiles = walk(root);
const files = {}; // path -> text, only what the reader may ask for

// Root level files and the .kiro text files (steering, hooks, specs only; never .kiro/settings).
const wanted = ["README.md", "LICENSE", "package.json"];
for (const path of wanted) files[path] = readText(path);
for (const path of allFiles) {
  if (/^\.kiro\/(steering|hooks|specs)\//.test(path) && !BINARY.test(path)) files[path] = readText(path);
}

// Root listing: top-level entries that exist locally, skipping secrets and heavy folders.
const rootEntries = readdirSync(root, { withFileTypes: true })
  .filter((e) => !isSecret(e.name) && e.name !== ".git" && !SKIP_DIRS.has(e.name))
  .sort((a, b) => (a.name < b.name ? -1 : 1))
  .map((e) => {
    if (e.isDirectory()) {
      return { name: e.name, path: e.name, type: "dir", size: 0, sha: fakeDirSha(e.name) };
    }
    const text = files[e.name];
    const size = text !== undefined ? Buffer.byteLength(text) : statSync(join(root, e.name)).size;
    return { name: e.name, path: e.name, type: "file", size, sha: text !== undefined ? gitSha(text) : fakeDirSha(e.name) };
  });

const kiroSha = rootEntries.find((e) => e.name === ".kiro")?.sha ?? fakeDirSha(".kiro");

// .kiro tree, paths relative to .kiro, blobs only plus the folders.
const kiroTree = Object.keys(files)
  .filter((p) => p.startsWith(".kiro/"))
  .map((p) => ({
    path: p.slice(".kiro/".length),
    type: "blob",
    size: Buffer.byteLength(files[p]),
    sha: gitSha(files[p]),
  }));

const licenseText = files["LICENSE"] ?? "";
const spdxId = /MIT License/i.test(licenseText)
  ? "MIT"
  : /Apache License/i.test(licenseText)
    ? "Apache-2.0"
    : "NOASSERTION";

const repoRecord = {
  name: REPO,
  full_name: `${OWNER}/${REPO}`,
  private: false,
  default_branch: DEFAULT_BRANCH,
  created_at: CREATED_AT,
  html_url: `https://github.com/${OWNER}/${REPO}`,
};
const licenseRecord = {
  name: "LICENSE",
  path: "LICENSE",
  license: { spdx_id: spdxId, name: spdxId },
};

const write = (name, value) => writeFileSync(join(outDir, name), `${JSON.stringify(value, null, 2)}\n`);

mkdirSync(outDir, { recursive: true });
write("repo.json", repoRecord);
write("license.json", licenseRecord);
write("contents-root.json", rootEntries);
write("tree-kiro.json", { sha: kiroSha, truncated: false, tree: kiroTree });
write("files.json", files);
write("file-list.json", allFiles);

console.log(`fixtures written to ${toPosix(relative(root, outDir))}: ${Object.keys(files).length} texts, ${allFiles.length} paths, license ${spdxId}`);
