/**
 * `totophetbot interview <schema.json> [--lang es] [--fake script.json] [--out dir]`
 *
 * Wires real input and output to `runInterview`: node:readline for the person's lines, the Bedrock
 * provider (or a scripted FakeProvider with --fake), and files for the approved export.
 * Prints file names and schema paths in errors, never answer text.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import { BedrockProvider, FakeProvider, type FakeScriptEntry, type ModelProvider } from "../providers/index.js";
import { loadSchema } from "../schema/index.js";
import { parseArgs, UsageError, USAGE, type CliArgs } from "./args.js";
import { runInterview, type InterviewIO } from "./interview.js";

export interface CliStreams {
  stdin: Readable;
  stdout: Writable;
  stderr: Writable;
  /** Relative paths are resolved against this directory. */
  cwd: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

async function readJson(file: string, what: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch {
    throw new UsageError(`cannot read ${what} ${file}`);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new UsageError(`${what} ${file} is not valid JSON`);
  }
}

/** A script file is a JSON array of `{ toolInput }`, `{ fail }` or `{ text }` entries. */
export function parseFakeScript(raw: unknown, file: string): FakeScriptEntry[] {
  if (!Array.isArray(raw)) throw new UsageError(`${file}: the script must be a JSON array`);
  return raw.map((item: unknown, i) => {
    if (!isRecord(item)) throw new UsageError(`${file}: entry ${i} must be an object`);
    const entry: FakeScriptEntry = {};
    if ("toolInput" in item) entry.toolInput = item["toolInput"];
    const fail = item["fail"];
    if (fail !== undefined) {
      if (fail !== "no-tool-call" && fail !== "provider-error") {
        throw new UsageError(`${file}: entry ${i} has an unknown "fail" value`);
      }
      entry.fail = fail;
    }
    if (typeof item["text"] === "string") entry.text = item["text"];
    return entry;
  });
}

/** `tour-onboarding` for `apps/tour-onboarding/schema.json`, else the file name without `.json`. */
export function exportBaseName(schemaPath: string): string {
  const stem = basename(schemaPath, ".json");
  return stem === "schema" ? basename(dirname(resolve(schemaPath))) : stem;
}

export async function main(argv: readonly string[], streams?: Partial<CliStreams>): Promise<number> {
  const stdin = streams?.stdin ?? process.stdin;
  const stdout = streams?.stdout ?? process.stdout;
  const stderr = streams?.stderr ?? process.stderr;
  const cwd = streams?.cwd ?? process.env["TOTOPHETBOT_CWD"] ?? process.cwd();

  let args: CliArgs;
  try {
    const parsed = parseArgs(argv);
    if (parsed.help) {
      stdout.write(`${USAGE}\n`);
      return 0;
    }
    args = parsed.args;
  } catch (error) {
    if (error instanceof UsageError) {
      stderr.write(`${error.message}\n${USAGE}\n`);
      return 2;
    }
    throw error;
  }

  const lines = createInterface({ input: stdin, terminal: false });
  // Start listening now, so lines that arrive while the schema loads are not lost.
  const iterator = lines[Symbol.asyncIterator]();
  try {
    const schemaFile = resolve(cwd, args.schemaPath);
    const schema = loadSchema(await readJson(schemaFile, "schema"));

    let provider: ModelProvider;
    if (args.fakePath !== undefined) {
      const scriptFile = resolve(cwd, args.fakePath);
      provider = new FakeProvider(parseFakeScript(await readJson(scriptFile, "script"), args.fakePath));
    } else {
      provider = new BedrockProvider();
    }

    const outDir = resolve(cwd, args.outDir ?? ".");
    const io: InterviewIO = {
      async read(prompt) {
        stdout.write(prompt);
        const next = await iterator.next();
        return next.done ? null : next.value;
      },
      write(text) {
        stdout.write(`${text}\n`);
      },
    };

    const result = await runInterview({
      schema,
      provider,
      language: args.language,
      io,
      baseName: exportBaseName(schemaFile),
      async saveFile(fileName, content) {
        await mkdir(outDir, { recursive: true });
        const target = join(outDir, fileName);
        // "wx": never overwrite an earlier export.
        await writeFile(target, content, { encoding: "utf8", flag: "wx" });
        return target;
      },
    });
    return result.status === "exported" ? 0 : 1;
  } catch (error) {
    if (error instanceof UsageError) {
      stderr.write(`${error.message}\n${USAGE}\n`);
      return 2;
    }
    // Error messages from the skeleton name fields and reasons, never answer values.
    stderr.write(`Error: ${error instanceof Error ? error.message : "unexpected failure"}\n`);
    return 1;
  } finally {
    lines.close();
  }
}
