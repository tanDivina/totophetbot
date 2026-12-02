export const USAGE =
  "Usage: totophetbot interview <schema.json> [--lang es] [--fake script.json] [--out dir]";

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

export interface CliArgs {
  command: "interview";
  schemaPath: string;
  /** Session language, BCP 47. Default "en". */
  language: string;
  /** A JSON file with a FakeProvider script. Without it the Bedrock provider is used. */
  fakePath?: string;
  /** Where the exported files go. Default: the current directory. */
  outDir?: string;
}

export type ParsedArgs = { help: true } | { help: false; args: CliArgs };

const VALUE_FLAGS = new Set(["--lang", "--fake", "--out"]);

/** Parse `interview <schema.json> [--lang x] [--fake file] [--out dir]`. Throws `UsageError`. */
export function parseArgs(argv: readonly string[]): ParsedArgs {
  // A lone "--" may be passed through by the launcher. It carries no meaning here.
  const tokens = argv.filter((t) => t !== "--");
  if (tokens.includes("-h") || tokens.includes("--help")) return { help: true };

  const positional: string[] = [];
  const flags = new Map<string, string>();
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] as string;
    if (!token.startsWith("--")) {
      positional.push(token);
      continue;
    }
    const eq = token.indexOf("=");
    const name = eq === -1 ? token : token.slice(0, eq);
    if (!VALUE_FLAGS.has(name)) throw new UsageError(`unknown option ${name}`);
    let value: string | undefined;
    if (eq !== -1) {
      value = token.slice(eq + 1);
    } else {
      value = tokens[i + 1];
      i += 1;
    }
    if (value === undefined || value === "" || (eq === -1 && value.startsWith("--"))) {
      throw new UsageError(`${name} needs a value`);
    }
    flags.set(name, value);
  }

  const [command, schemaPath, ...rest] = positional;
  if (command !== "interview") throw new UsageError("the first argument must be the command: interview");
  if (schemaPath === undefined) throw new UsageError("missing <schema.json>");
  if (rest.length > 0) throw new UsageError("too many arguments");

  const language = flags.get("--lang") ?? "en";
  try {
    Intl.getCanonicalLocales(language);
  } catch {
    throw new UsageError(`--lang ${language} is not a valid language tag`);
  }

  const args: CliArgs = { command: "interview", schemaPath, language };
  const fake = flags.get("--fake");
  if (fake !== undefined) args.fakePath = fake;
  const out = flags.get("--out");
  if (out !== undefined) args.outDir = out;
  return { help: false, args };
}
