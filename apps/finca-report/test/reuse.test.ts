import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The reuse test of the finca report. The app is a schema, prompts, voice input, exports and a
// skin. It must not reach into the skeleton's files: the only way in is the public entry point
// `@totophetbot/skeleton`. This test reads the app source as text and lists every import that
// breaks that rule. It does not run any app code.

const PUBLIC_ENTRY = "@totophetbot/skeleton";

const here = fileURLToPath(import.meta.url);
const appRoot = resolve(dirname(here), "..");
const repoRoot = resolve(appRoot, "../..");

const SOURCE_FILE = /\.(?:[cm]?[jt]sx?)$/;
const SKIPPED_DIRS = new Set(["node_modules", ".next", "dist", "out", "coverage", ".turbo", ".vercel"]);

interface SourceFile {
  /** Absolute path. */
  path: string;
  /** Path from the app root, with forward slashes. */
  name: string;
  text: string;
}

/** Every JS or TS file of the app. This file is left out: its own examples would match. */
function appSources(dir: string = appRoot): SourceFile[] {
  const found: SourceFile[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) found.push(...appSources(path));
    } else if (SOURCE_FILE.test(entry.name) && path !== here) {
      found.push({ path, name: relative(appRoot, path).split("\\").join("/"), text: readFileSync(path, "utf8") });
    }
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
    const outside = relative(appRoot, resolve(dirname(fromFile), specifier)).startsWith("..");
    return outside ? "a relative path that leaves the app" : undefined;
  }
  if (/(^|\/)skeleton(\/|$)/.test(specifier)) return "a path into the skeleton folder";
  if (/(^|\/)apps\//.test(specifier)) return "a path into another app";
  return undefined;
}

/** One line per bad import, for example "src/x.ts: ../../../skeleton/src/a.js (a relative path ...)". */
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
    expect(bad(`export { a } from "./recognizer.js";`)).toEqual([]);
    expect(bad(`import { readFileSync } from "node:fs";`)).toEqual([]);
    expect(bad(`import fc from "fast-check";`)).toEqual([]);
  });
});

describe("finca-report reuses the skeleton without engine changes", () => {
  it("scans the app source, not an empty list", () => {
    const names = sources.map((s) => s.name);
    expect(names).toContain("src/labels.ts");
    expect(names).toContain("src/export/guard.ts");
    expect(names).toContain("src/prompts/extraction.ts");
    expect(names).toContain("src/voice/recognizer.ts");
    expect(names).toContain("samples/build-session.ts");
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
    expect(users).toContain("src/prompts/extraction.ts");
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

  it("can only be reached through the skeleton's single export", () => {
    const pkg = JSON.parse(readFileSync(join(repoRoot, "skeleton", "package.json"), "utf8")) as {
      exports?: Record<string, string>;
    };
    expect(Object.keys(pkg.exports ?? {})).toEqual(["."]);
  });

  it("adds no engine folder to src/: the skeleton's own modules are not copied", () => {
    // `export` is a folder name in both on purpose: the skeleton has the generic exporters, the
    // app has the report templates. Every other skeleton module folder is engine code.
    const engineFolders = readdirSync(join(repoRoot, "skeleton", "src"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== "export")
      .map((entry) => entry.name);
    expect(engineFolders.length).toBeGreaterThan(0);
    const appFolders = readdirSync(join(appRoot, "src"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    for (const folder of appFolders) expect(engineFolders, folder).not.toContain(folder);
  });
});
