import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The reuse test of abuela. The app is a schema, prompts, labels and exporters. It must not reach
// into the skeleton's files: the only way in is the public entry point `@totophetbot/skeleton`.
// This test reads the app source as text and lists every import that breaks that rule. It also
// checks that nothing under `skeleton/` changed. It does not run any app code and changes no file.

const PUBLIC_ENTRY = "@totophetbot/skeleton";
const EM_DASH = "\u2014";

const here = fileURLToPath(import.meta.url);
const appRoot = resolve(dirname(here), "..");
const repoRoot = resolve(appRoot, "../..");

const SCANNED_DIRS = ["src", "app", "test"];
const SOURCE_FILE = /\.(?:[cm]?[jt]sx?)$/;
const SKIPPED_DIRS = new Set(["node_modules", ".next", "dist", "out", "coverage", ".turbo", ".vercel"]);

interface SourceFile {
  /** Absolute path. */
  path: string;
  /** Path from the app root, with forward slashes. */
  name: string;
  text: string;
}

function walk(dir: string, found: SourceFile[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) walk(path, found);
    } else if (SOURCE_FILE.test(entry.name) && path !== here) {
      found.push({ path, name: relative(appRoot, path).split("\\").join("/"), text: readFileSync(path, "utf8") });
    }
  }
}

/** Every JS or TS file in `src`, `app` and `test`. This file is left out: its own examples would match. */
function appSources(): SourceFile[] {
  const found: SourceFile[] = [];
  for (const dir of SCANNED_DIRS) {
    const path = join(appRoot, dir);
    if (existsSync(path)) walk(path, found);
  }
  return found.sort((a, b) => a.name.localeCompare(b.name));
}

/** The module names a file imports: `from "x"`, `import "x"`, `import("x")` and `require("x")`. */
function specifiers(text: string): string[] {
  const pattern = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)(["'`])([^"'`\n]+)\1/g;
  const found: string[] = [];
  for (const match of text.matchAll(pattern)) {
    const specifier = match[2];
    if (specifier !== undefined) found.push(specifier);
  }
  return found;
}

/** Why a module name is not allowed, or `undefined` when it is fine. */
function problemWith(specifier: string, fromFile: string): string | undefined {
  if (specifier === PUBLIC_ENTRY) return undefined;
  if (specifier.startsWith("@totophetbot/")) return "a package path other than the public entry";
  if (specifier.startsWith(".")) {
    const target = resolve(dirname(fromFile), specifier);
    const rel = relative(repoRoot, target).split("\\").join("/");
    if (/(^|\/)skeleton(\/|$)/.test(rel)) return "a path into the skeleton folder";
    return relative(appRoot, target).startsWith("..") ? "a relative path that leaves the app" : undefined;
  }
  if (/(^|\/)skeleton(\/|$)/.test(specifier)) return "a path into the skeleton folder";
  if (/(^|\/)apps\//.test(specifier)) return "a path into another app";
  return undefined;
}

/** One line per bad import, for example "src/x.ts: ../../../skeleton/src/a.js (a path into ...)". */
function violationsIn(name: string, path: string, text: string): string[] {
  const out: string[] = [];
  for (const specifier of specifiers(text)) {
    const problem = problemWith(specifier, path);
    if (problem !== undefined) out.push(`${name}: ${specifier} (${problem})`);
  }
  return out;
}

const sources = appSources();

describe("the import scanner", () => {
  const inApp = join(appRoot, "src", "example.ts");
  const bad = (text: string): string[] => violationsIn("src/example.ts", inApp, text);

  it("flags deep skeleton imports in every import form", () => {
    expect(bad(`import { main } from "@totophetbot/skeleton/src/cli/main.js";`)).toHaveLength(1);
    expect(bad(`import { x } from "../../../skeleton/src/index.js";`)).toHaveLength(1);
    expect(bad(`export * from "../../../skeleton";`)).toHaveLength(1);
    expect(bad(`const m = await import("@totophetbot/skeleton/dist/index.js");`)).toHaveLength(1);
    expect(bad(`const m = require("skeleton/src/index");`)).toHaveLength(1);
    expect(bad(`import "@totophetbot/skeleton/src/side-effect.js";`)).toHaveLength(1);
    expect(bad(`import {\n  a,\n  b,\n} from "@totophetbot/skeleton/src/schema/index.js";`)).toHaveLength(1);
  });

  it("flags imports of another app or another package of this repo", () => {
    expect(bad(`import { x } from "../../tour-onboarding/src/labels.js";`)).toHaveLength(1);
    expect(bad(`import { x } from "apps/tour-onboarding/src/labels.js";`)).toHaveLength(1);
    expect(bad(`import { x } from "@totophetbot/tour-onboarding";`)).toHaveLength(1);
  });

  it("allows the public entry, the app's own files and outside packages", () => {
    expect(bad(`import { loadSchema } from "@totophetbot/skeleton";`)).toEqual([]);
    expect(bad(`import type { Session } from '@totophetbot/skeleton';`)).toEqual([]);
    expect(bad(`import type { Lang } from "../labels.js";`)).toEqual([]);
    expect(bad(`export { a } from "./card.js";`)).toEqual([]);
    expect(bad(`import { readFileSync } from "node:fs";`)).toEqual([]);
    expect(bad(`import fc from "fast-check";`)).toEqual([]);
  });
});

describe("abuela reuses the skeleton without engine changes", () => {
  it("scans the app source, not an empty list", () => {
    const names = sources.map((s) => s.name);
    expect(names).toContain("src/labels.ts");
    expect(names).toContain("src/export/guard.ts");
    expect(names).toContain("src/export/card.ts");
    expect(names).toContain("src/prompts/en.ts");
    expect(names).toContain("test/export.test.ts");
    expect(names).not.toContain("test/reuse.test.ts");
  });

  it("has no deep skeleton imports, and no import that leaves the app", () => {
    const violations = sources.flatMap((s) => violationsIn(s.name, s.path, s.text));
    expect(violations).toEqual([]);
  });

  it("does import the skeleton, through the public entry point", () => {
    const users = sources.filter((s) => specifiers(s.text).includes(PUBLIC_ENTRY)).map((s) => s.name);
    expect(users).toContain("src/export/guard.ts");
    expect(users).toContain("src/start.ts");
    expect(users).toContain("test/export.test.ts");
  });

  it("depends on the skeleton package and on no other package of this repo", () => {
    const pkg = JSON.parse(readFileSync(join(appRoot, "package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const all = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(Object.keys(all).filter((name) => name.startsWith("@totophetbot/"))).toEqual([PUBLIC_ENTRY]);
    for (const [name, version] of Object.entries(all)) {
      expect(version, name).not.toMatch(/^(file:|link:|\.|\/)/);
    }
  });

  it("has no em dash in the README", () => {
    const readme = readFileSync(join(appRoot, "README.md"), "utf8");
    expect(readme.includes(EM_DASH)).toBe(false);
  });
});

// The diff check. The base is the commit before the abuela work. By default that is HEAD, which is
// right while the abuela work is not committed yet. Once it is committed, set ABUELA_BASE to the
// commit before it (for example `ABUELA_BASE=bd20fd6 npm test`). Only reads git, changes nothing.

function git(args: string[]): string {
  return execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" });
}

/** Paths under `skeleton/` that differ from `base`, including new files not yet tracked. */
function skeletonChanges(base: string): string[] {
  const changed = git(["diff", "--name-only", base, "--", "skeleton/"]);
  const untracked = git(["ls-files", "--others", "--exclude-standard", "--", "skeleton/"]);
  const paths = `${changed}\n${untracked}`.split("\n").filter((line) => line.trim() !== "");
  return [...new Set(paths)].sort();
}

describe("the skeleton diff check", () => {
  it("lists changed and new files under skeleton/ by path", () => {
    // Sanity check of the helper on a base that differs from the working tree by many files.
    const empty = git(["hash-object", "-t", "tree", "/dev/null"]).trim();
    expect(skeletonChanges(empty).length).toBeGreaterThan(0);
  });

  it("finds no added, changed or untracked file under skeleton/", () => {
    const base = process.env.ABUELA_BASE ?? "HEAD";
    expect(skeletonChanges(base), `files changed under skeleton/ since ${base}`).toEqual([]);
  });
});
