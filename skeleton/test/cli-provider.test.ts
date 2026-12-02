import { tmpdir } from "node:os";
import { Readable, Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { main } from "../src/cli/index.js";

// The CLI picks its provider with createProviderFromEnv when --fake is not given. These runs
// never reach a model: the first fails before the interview, the second ends its input at once.

const schemaFile = fileURLToPath(new URL("../../apps/tour-onboarding/schema.json", import.meta.url));

afterEach(() => {
  vi.unstubAllEnvs();
});

async function run() {
  let out = "";
  let err = "";
  const collect = (sink: (text: string) => void) =>
    new Writable({
      write(chunk: Buffer, _encoding, done) {
        sink(chunk.toString("utf8"));
        done();
      },
    });
  const stdin = new Readable({
    read() {
      this.push(null);
    },
  });
  const code = await main(["interview", schemaFile], {
    stdin,
    stdout: collect((t) => (out += t)),
    stderr: collect((t) => (err += t)),
    cwd: tmpdir(),
  });
  return { code, out, err };
}

describe("skeleton CLI without --fake", () => {
  it("exits 1 and names ANTHROPIC_API_KEY when the default provider has no key", async () => {
    vi.stubEnv("MODEL_PROVIDER", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const { code, out, err } = await run();
    expect(code).toBe(1);
    expect(err).toContain("ANTHROPIC_API_KEY is not set");
    expect(out).toBe("");
  });

  it("builds the provider from the environment and starts the interview", async () => {
    vi.stubEnv("MODEL_PROVIDER", "anthropic");
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    const { code, out, err } = await run();
    expect(err).toBe("");
    expect(out).toContain("What is the name of your business, as guests should see it?");
    // The input ended before any reply, so no model call was made.
    expect(code).toBe(1);
  });
});
