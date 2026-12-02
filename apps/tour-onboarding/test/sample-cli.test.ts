import { createReadStream } from "node:fs";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { main } from "../../../skeleton/src/cli/main.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Runs the skeleton CLI in-process with the fake provider and the Sendero Verde sample, offline,
// and checks the exports against the committed files in samples/cli-run.

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../..");
const samples = resolve(here, "../samples");
const expectedDir = join(samples, "cli-run");

// The approval time is the time of the run, so it is blanked before comparing.
const ISO_TIME = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g;
const normalize = (text: string): string => text.replace(ISO_TIME, "<time>");

let runDir = "";
let code = -1;
let stdout = "";
let stderr = "";

beforeAll(async () => {
  runDir = await mkdtemp(join(tmpdir(), "sendero-verde-test-"));
  const outStream = new PassThrough();
  const errStream = new PassThrough();
  outStream.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")));
  errStream.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf8")));
  code = await main(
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
      stdout: outStream,
      stderr: errStream,
    },
  );
});

afterAll(async () => {
  if (runDir) await rm(runDir, { recursive: true, force: true });
});

describe("sendero verde sample run", () => {
  it("reaches approval and exports", () => {
    expect(stderr).toBe("");
    expect(code).toBe(0);
    expect(stdout.length).toBeGreaterThan(0);
  });

  it("writes a JSON and a Markdown export that match samples/cli-run", async () => {
    const written = (await readdir(runDir)).sort();
    expect(written).toHaveLength(2);
    for (const name of written) {
      const ext = name.endsWith(".md") ? ".md" : ".json";
      const expected = await readFile(join(expectedDir, `tour-onboarding${ext}`), "utf8");
      const actual = await readFile(join(runDir, name), "utf8");
      expect(normalize(actual)).toBe(normalize(expected));
    }
  });

  it("exports an approved record that carries a content hash", async () => {
    const markdown = (await readdir(runDir)).find((n) => n.endsWith(".md"));
    expect(markdown).toBeDefined();
    const text = await readFile(join(runDir, markdown as string), "utf8");
    expect(text).toMatch(/Approved .*Content hash: `[0-9a-f]{64}`/);
  });
});
