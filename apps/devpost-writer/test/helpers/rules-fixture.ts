import { readFileSync } from "node:fs";
import { loadSchema, type LoadedSchema } from "@totophetbot/skeleton";

// Shared by the rules reader and checklist tests. Everything is read from recorded files.

export const SAMPLE_RULES_TEXT: string = readFileSync(
  new URL("../fixtures/rules/sample-rules.md", import.meta.url),
  "utf8",
);

/** The model reply recorded for the sample rules (one `record_requirements` tool input). */
export function recordedRequirementsInput(): unknown {
  return JSON.parse(readFileSync(new URL("../fixtures/rules/sample-requirements.json", import.meta.url), "utf8"));
}

export function devpostSchema(): LoadedSchema {
  return loadSchema(JSON.parse(readFileSync(new URL("../../schema.json", import.meta.url), "utf8")));
}
