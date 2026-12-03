import { readFileSync } from "node:fs";
import {
  addItem,
  approveSession,
  change,
  checkRecord,
  createSession,
  loadSchema,
  skip,
  type FieldPath,
  type Session,
  type Source,
} from "@totophetbot/skeleton";

export const schema = loadSchema(
  JSON.parse(readFileSync(new URL("../../schema.json", import.meta.url), "utf8")) as unknown,
);

export const SOURCE: Source = { kind: "reply", turn: 0, quote: "test reply" };
export const APPROVED_AT = "2026-12-01T00:00:00.000Z";

export interface BuildOptions {
  language?: string;
  /** Number of ingredients in the session. Default 1. */
  ingredients?: number;
  /** Fields to confirm, by path. */
  values: Record<FieldPath, unknown>;
  /** Fields to skip, by path. Every other field stays empty. */
  skipped?: readonly FieldPath[];
}

/** Build a session with the skeleton's own transitions and take it through approval. */
export function approvedSession(options: BuildOptions): Session {
  let session = createSession(schema, { language: options.language ?? "en" });
  for (let i = 1; i < (options.ingredients ?? 1); i++) session = addItem(session, schema, "/recipe/ingredients");
  const skipped = new Set(options.skipped ?? []);
  for (const info of schema.fields(session)) {
    if (Object.hasOwn(options.values, info.path)) {
      session = change(session, info.path, options.values[info.path], SOURCE);
    } else if (skipped.has(info.path)) {
      session = skip(session, info.path);
    }
  }
  session = checkRecord(session, schema);
  if (session.step !== "approval") {
    // A test builder bug. The message names paths, never values.
    throw new Error(
      `test session did not reach approval (step ${session.step}, invalid: ${Object.keys(session.invalid).join(", ")})`,
    );
  }
  return approveSession(session, schema, APPROVED_AT);
}

// A fictional family and recipe. Not real people.
export const SAMPLE_VALUES: Record<FieldPath, unknown> = {
  "/recipe/dishName": "Arroz con leche de la Abuela Lola",
  "/recipe/taughtBy": "Abuela Lola",
  "/recipe/taughtWhen": "in the nineties",
  "/recipe/servings": 6,
  "/recipe/ingredients/0/name": "canela",
  "/recipe/ingredients/0/amount": "1",
  "/recipe/ingredients/0/unit": "rama",
  "/recipe/ingredients/0/original_words": "una ramita",
  "/recipe/ingredients/1/name": "sal",
  "/recipe/ingredients/1/original_words": "un puñito",
  "/recipe/ingredients/2/name": "arroz",
  "/recipe/ingredients/2/amount": "1",
  "/recipe/ingredients/2/unit": "cup",
  "/recipe/ingredients/2/original_words": "1 cup",
  "/recipe/steps": ["Wash the rice.", "Simmer with the cinnamon.", "Add milk slowly."],
  "/recipe/story": "She made it every Sunday after church.",
  "/recipe/madeWhen": "Sundays",
  "/recipe/tips": "Stir all the time.",
  "/recipe/photoCaption": "Lola at the stove",
};

export function sampleSession(language = "en"): Session {
  return approvedSession({ language, ingredients: 3, values: SAMPLE_VALUES });
}
