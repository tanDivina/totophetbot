#!/usr/bin/env node
// Launcher for the `totophetbot` command. The CLI is TypeScript, so this file runs it through
// vite-node, which is already installed in the workspace (it comes with vitest). It looks for
// node_modules/.bin/vite-node from this package upwards, then passes the arguments through.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const entry = join(packageRoot, "src", "cli", "bin.ts");
const windows = process.platform === "win32";
const executable = windows ? "vite-node.cmd" : "vite-node";

function findViteNode() {
  let dir = packageRoot;
  for (;;) {
    const candidate = join(dir, "node_modules", ".bin", executable);
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

const viteNode = findViteNode();
if (viteNode === undefined) {
  console.error("totophetbot: vite-node was not found. Run `npm install` in the repository first.");
  process.exit(1);
}

const result = spawnSync(viteNode, ["--root", packageRoot, entry, "--", ...process.argv.slice(2)], {
  stdio: "inherit",
  shell: windows,
  // vite-node may change the working directory. The CLI resolves relative paths against this.
  env: { ...process.env, TOTOPHETBOT_CWD: process.cwd() },
});

if (result.error) {
  console.error(`totophetbot: could not start vite-node: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
