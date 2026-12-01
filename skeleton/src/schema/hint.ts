import { INTERVIEW_KEYS, SchemaError, type FieldPath, type InterviewHint, type Localized } from "./types.js";
import { isNode } from "./tree.js";

const ALLOWED = new Set<string>(INTERVIEW_KEYS);

function isWellFormedTag(tag: string): boolean {
  try {
    Intl.getCanonicalLocales(tag);
    return true;
  } catch {
    return false;
  }
}

const isNonEmptyString = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isStringList = (v: unknown): v is string[] => Array.isArray(v) && v.every(isNonEmptyString);

function readLocalized<T>(
  value: unknown,
  path: FieldPath,
  key: string,
  isLeaf: (v: unknown) => v is T,
  describe: string,
): Localized<T> {
  if (isLeaf(value)) return value;
  if (isNode(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) throw new SchemaError(path, `x-interview.${key} must not be an empty map`);
    for (const [tag, entry] of entries) {
      if (!isWellFormedTag(tag)) {
        throw new SchemaError(path, `x-interview.${key} has a key that is not a BCP 47 language tag: ${JSON.stringify(tag)}`);
      }
      if (!isLeaf(entry)) throw new SchemaError(path, `x-interview.${key}[${JSON.stringify(tag)}] must be ${describe}`);
    }
    return value as Record<string, T>;
  }
  throw new SchemaError(path, `x-interview.${key} must be ${describe}, or a map of language tag to ${describe}`);
}

/** Check one `x-interview` object. Throws a SchemaError naming the field path. */
export function readHint(raw: unknown, path: FieldPath): InterviewHint {
  if (!isNode(raw)) throw new SchemaError(path, "x-interview must be an object");
  for (const key of Object.keys(raw)) {
    if (!ALLOWED.has(key)) {
      throw new SchemaError(path, `unknown x-interview key ${JSON.stringify(key)} (allowed: ${INTERVIEW_KEYS.join(", ")})`);
    }
  }

  const hint: InterviewHint = {};
  if ("question" in raw) {
    hint.question = readLocalized(raw["question"], path, "question", isNonEmptyString, "a non-empty string");
  }
  if ("examples" in raw) {
    hint.examples = readLocalized(raw["examples"], path, "examples", isStringList, "an array of non-empty strings");
  }
  if ("language" in raw) {
    const language = raw["language"];
    if (typeof language !== "string" || !isWellFormedTag(language)) {
      throw new SchemaError(path, "x-interview.language must be a BCP 47 language tag");
    }
    hint.language = language;
  }
  if ("sensitive" in raw) {
    if (typeof raw["sensitive"] !== "boolean") throw new SchemaError(path, "x-interview.sensitive must be true or false");
    hint.sensitive = raw["sensitive"];
  }
  if ("order" in raw) {
    const order = raw["order"];
    if (typeof order !== "number" || !Number.isFinite(order)) {
      throw new SchemaError(path, "x-interview.order must be a finite number");
    }
    hint.order = order;
  }
  return hint;
}
