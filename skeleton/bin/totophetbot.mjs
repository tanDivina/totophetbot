#!/usr/bin/env node
// Launcher for the `totophetbot` command. The CLI is TypeScript, so this file bundles
// src/cli/bin.ts with esbuild into skeleton/.cache/cli.mjs and imports that bundle in this process.
//
// Why not vite-node: when stdin is a pipe that closes while main() is awaiting, vite-node exits
// with code 0 and prints nothing. Plain node runs the same code correctly.
//
// The bundle lives inside skeleton/ so that packages kept external (@aws-sdk/client-bedrock-runtime,
// ajv) resolve from the workspace node_modules. esbuild comes with vite, which comes with vitest.
// It is resolved from the repository, not added as a dependency.

import { existsSync, readdirSync, realpathSync, renameSync, rmSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const launcherFile = fileURLToPath(import.meta.url);
export const packageRoot = resolve(dirname(launcherFile), "..");
const defaultEntry = join(packageRoot, "src", "cli", "bin.ts");
const defaultSourceDir = join(packageRoot, "src");
const defaultBundle = join(packageRoot, ".cache", "cli.mjs");

export class EsbuildNotFoundError extends Error {
  constructor() {
    super("esbuild was not found. Run `npm install` in the repository first (esbuild comes with vitest).");
    this.name = "EsbuildNotFoundError";
  }
}

/** Path of the esbuild entry file as resolved from this package upwards, or undefined. */
export function resolveEsbuild() {
  try {
    return createRequire(launcherFile).resolve("esbuild");
  } catch {
    return undefined;
  }
}

/** The esbuild module. Throws EsbuildNotFoundError when it cannot be resolved or loaded. */
export function loadEsbuild() {
  const entry = resolveEsbuild();
  if (entry === undefined) throw new EsbuildNotFoundError();
  try {
    return createRequire(launcherFile)(entry);
  } catch {
    throw new EsbuildNotFoundError();
  }
}

/** Newest modification time (ms) of any file under `dir`, 0 when there is none. */
export function newestMtime(dir) {
  let newest = 0;
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    const time = item.isDirectory() ? newestMtime(path) : statSync(path).mtimeMs;
    if (time > newest) newest = time;
  }
  return newest;
}

/** True when the bundle is missing or any file under `sourceDir` is newer than it. */
export function isStale(bundleFile, sourceDir = defaultSourceDir) {
  if (!existsSync(bundleFile)) return true;
  return newestMtime(sourceDir) > statSync(bundleFile).mtimeMs;
}

/**
 * Bundles the CLI entry into `bundleFile` unless it is up to date. Returns `{ file, rebuilt }`.
 * The bundle is written to a temporary name first and renamed, so a second launch running at the
 * same time never imports a half-written file.
 */
export async function ensureBundle(options = {}) {
  const {
    esbuild = loadEsbuild(),
    entry = defaultEntry,
    sourceDir = defaultSourceDir,
    bundleFile = defaultBundle,
  } = options;

  if (!isStale(bundleFile, sourceDir)) return { file: bundleFile, rebuilt: false };

  mkdirSync(dirname(bundleFile), { recursive: true });
  const temporary = `${bundleFile}.${process.pid}.tmp`;
  try {
    await esbuild.build({
      entryPoints: [entry],
      outfile: temporary,
      absWorkingDir: packageRoot,
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node20",
      packages: "external",
      logLevel: "error",
    });
    renameSync(temporary, bundleFile);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
  return { file: bundleFile, rebuilt: true };
}

async function run() {
  let esbuild;
  try {
    esbuild = loadEsbuild();
  } catch (error) {
    console.error(`totophetbot: ${error instanceof Error ? error.message : "esbuild was not found."}`);
    process.exit(1);
  }

  let bundle;
  try {
    bundle = await ensureBundle({ esbuild });
  } catch (error) {
    // esbuild has already printed the compile errors with file and line.
    console.error(`totophetbot: could not build the CLI: ${error instanceof Error ? error.message : "unknown error"}`);
    process.exit(1);
  }

  // bin.ts reads process.argv and sets process.exitCode, so nothing else is passed along.
  await import(pathToFileURL(bundle.file).href);
}

// Run only when started as the command, not when a test imports this file.
function isEntryPoint() {
  const started = process.argv[1];
  if (started === undefined) return false;
  try {
    return realpathSync(started) === realpathSync(launcherFile);
  } catch {
    return false;
  }
}

if (isEntryPoint()) await run();
