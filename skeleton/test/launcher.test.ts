import { existsSync, readFileSync, statSync, utimesSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Tests the launcher's helpers only. No stdin, no child process, no real CLI run.
interface Launcher {
  resolveEsbuild(): string | undefined;
  loadEsbuild(): { build: unknown };
  isStale(bundleFile: string, sourceDir?: string): boolean;
  ensureBundle(options?: { bundleFile?: string }): Promise<{ file: string; rebuilt: boolean }>;
  EsbuildNotFoundError: new () => Error;
}

const launcherFile = fileURLToPath(new URL("../bin/totophetbot.mjs", import.meta.url));

describe("totophetbot launcher", () => {
  let launcher: Launcher;
  let dir: string;

  beforeAll(async () => {
    launcher = (await import(/* @vite-ignore */ pathToFileURL(launcherFile).href)) as Launcher;
    dir = await mkdtemp(join(tmpdir(), "totophetbot-launcher-"));
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("does not start the CLI when imported", () => {
    // Importing above would have hung or exited the test run if the launcher had started main().
    expect(typeof launcher.ensureBundle).toBe("function");
  });

  it("resolves esbuild from the repository", () => {
    const entry = launcher.resolveEsbuild();
    expect(entry).toBeDefined();
    expect(entry).toContain("esbuild");
    expect(existsSync(entry as string)).toBe(true);
    expect(typeof launcher.loadEsbuild().build).toBe("function");
  });

  it("builds the CLI bundle, and skips the build while it is up to date", async () => {
    const bundleFile = join(dir, "cli.mjs");
    expect(launcher.isStale(bundleFile)).toBe(true);

    const first = await launcher.ensureBundle({ bundleFile });
    expect(first).toEqual({ file: bundleFile, rebuilt: true });
    expect(statSync(bundleFile).size).toBeGreaterThan(0);
    const code = readFileSync(bundleFile, "utf8");
    // Packages stay external, so they resolve from node_modules next to the bundle.
    expect(code).toContain('"@aws-sdk/client-bedrock-runtime"');

    expect(launcher.isStale(bundleFile)).toBe(false);
    const second = await launcher.ensureBundle({ bundleFile });
    expect(second).toEqual({ file: bundleFile, rebuilt: false });
  }, 30_000);

  it("rebuilds when a source file is newer than the bundle", async () => {
    const bundleFile = join(dir, "old-cli.mjs");
    await launcher.ensureBundle({ bundleFile });
    const longAgo = new Date(1_000_000);
    utimesSync(bundleFile, longAgo, longAgo);
    expect(launcher.isStale(bundleFile)).toBe(true);

    const result = await launcher.ensureBundle({ bundleFile });
    expect(result.rebuilt).toBe(true);
    expect(launcher.isStale(bundleFile)).toBe(false);
  }, 30_000);

  it("names the problem when esbuild is missing", () => {
    const error = new launcher.EsbuildNotFoundError();
    expect(error.message).toContain("esbuild was not found");
    expect(error.message).not.toContain("\u2014");
  });
});
