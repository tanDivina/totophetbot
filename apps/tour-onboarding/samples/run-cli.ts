/**
 * Runs the skeleton CLI with the fake provider and the Sendero Verde sample, offline.
 * It reads only the schema, the sample script and the sample replies. No network, no .env.
 *
 * From the repo root:
 *   node node_modules/.bin/vite-node apps/tour-onboarding/samples/run-cli.ts
 *
 * The CLI names its files with the current time, so this copies them to stable names in
 * apps/tour-onboarding/samples/cli-run/. The approval time inside them is the time of the run.
 */

import { copyFile, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "../../../skeleton/src/cli/main.js";

const samples = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(samples, "../../..");
const runDir = await mkdtemp(join(tmpdir(), "sendero-verde-"));

try {
  const code = await main(
    [
      "interview",
      "apps/tour-onboarding/schema.json",
      "--fake",
      "apps/tour-onboarding/samples/sendero-verde.script.json",
      "--out",
      runDir,
    ],
    {
      cwd: repoRoot,
      stdin: createReadStream(join(samples, "sendero-verde.replies.txt")),
      stdout: process.stdout,
      stderr: process.stderr,
    },
  );
  if (code !== 0) throw new Error(`the CLI ended with code ${code}`);

  const target = join(samples, "cli-run");
  await mkdir(target, { recursive: true });
  for (const name of await readdir(runDir)) {
    const ext = name.endsWith(".md") ? ".md" : ".json";
    await copyFile(join(runDir, name), join(target, `tour-onboarding${ext}`));
  }
} finally {
  await rm(runDir, { recursive: true, force: true });
}
