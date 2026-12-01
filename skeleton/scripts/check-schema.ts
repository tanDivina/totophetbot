/**
 * Loads app schemas with the skeleton loader and reports problems.
 *
 * Usage (from the repo root):
 *   npx vite-node skeleton/scripts/check-schema.ts -- apps/tour-onboarding/schema.json
 *   npx vite-node skeleton/scripts/check-schema.ts            (checks every apps/<name>/schema.json)
 *
 * Exit code 0 when every schema loads, 1 when any fails, 2 on a usage error.
 * Prints file names and schema paths only, never answer data.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadSchema } from "../src/schema/load.js";
import { SchemaError } from "../src/schema/types.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

function allAppSchemas(): string[] {
  const appsDir = join(repoRoot, "apps");
  if (!existsSync(appsDir)) return [];
  return readdirSync(appsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(appsDir, entry.name, "schema.json"))
    .filter((file) => existsSync(file))
    .sort();
}

function check(file: string): boolean {
  const shown = relative(repoRoot, file) || file;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    console.error(`FAIL ${shown}: cannot read as JSON: ${reason}`);
    return false;
  }
  try {
    const loaded = loadSchema(raw);
    console.log(`ok   ${shown} (${loaded.id})`);
    return true;
  } catch (e) {
    if (e instanceof SchemaError) {
      console.error(`FAIL ${shown}: ${e.message}`);
    } else {
      console.error(`FAIL ${shown}: ${e instanceof Error ? e.message : String(e)}`);
    }
    return false;
  }
}

// Arguments after "--" (vite-node passes them through); ignore anything that is not a path.
const args = process.argv.slice(2).filter((arg) => arg !== "--" && arg.endsWith(".json"));
const files = args.length > 0 ? args.map((arg) => resolve(process.cwd(), arg)) : allAppSchemas();

if (files.length === 0) {
  console.log("No apps/*/schema.json files found, nothing to check.");
  process.exit(0);
}

const results = files.map(check);
process.exit(results.every(Boolean) ? 0 : 1);
