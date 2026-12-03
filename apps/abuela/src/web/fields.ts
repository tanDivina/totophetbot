import type { Lang } from "../labels.js";

// Field names and value display for the interview text. The schema `title` is English only,
// so the Spanish interview needs its own names. Keys are field paths without array indexes.

/** "/recipe/ingredients/2/amount" becomes "recipe/ingredients/amount". */
export function fieldKey(path: string): string {
  return path
    .split("/")
    .filter((segment) => segment !== "" && !/^\d+$/.test(segment))
    .join("/");
}

const NAMES: Record<Lang, Record<string, string>> = {
  en: {
    "recipe/dishName": "dish name",
    "recipe/taughtBy": "who taught you the dish",
    "recipe/taughtWhen": "when you learned it",
    "recipe/servings": "servings",
    "recipe/ingredients/name": "ingredient name",
    "recipe/ingredients/amount": "amount",
    "recipe/ingredients/unit": "unit",
    "recipe/ingredients/original_words": "your own words for the amount",
    "recipe/steps": "steps",
    "recipe/story": "story",
    "recipe/madeWhen": "when it is made",
    "recipe/tips": "tips",
    "recipe/photoCaption": "photo caption",
  },
  es: {
    "recipe/dishName": "nombre del plato",
    "recipe/taughtBy": "quién le enseñó el plato",
    "recipe/taughtWhen": "cuándo lo aprendió",
    "recipe/servings": "porciones",
    "recipe/ingredients/name": "nombre del ingrediente",
    "recipe/ingredients/amount": "cantidad",
    "recipe/ingredients/unit": "unidad",
    "recipe/ingredients/original_words": "sus propias palabras para la cantidad",
    "recipe/steps": "pasos",
    "recipe/story": "historia",
    "recipe/madeWhen": "cuándo se prepara",
    "recipe/tips": "consejos",
    "recipe/photoCaption": "pie de foto",
  },
};

/** Every field key that has a name, so a test can check the table against the schema. */
export const FIELD_KEYS: readonly string[] = Object.keys(NAMES.en);

/** A short name for a field, as a plain noun phrase to use inside a sentence. */
export function fieldName(path: string, lang: Lang): string {
  const key = fieldKey(path);
  return NAMES[lang][key] ?? key.split("/").pop() ?? path;
}

/** One line of text: runs of white space, including line breaks, become one space. */
export function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function scalar(value: unknown): string {
  if (typeof value === "string") return oneLine(value);
  return String(value);
}

/**
 * A stored value as one line of text for a sentence. It only changes how a value looks, never
 * the stored value, and it never translates the person's own words.
 */
export function displayValue(value: unknown): string {
  if (Array.isArray(value)) return value.map(scalar).join(", ");
  return scalar(value);
}

/**
 * A stored value for a list of answers. The steps keep their order and their own line each, with
 * a number. Every other value is the same text `displayValue` gives.
 */
export function displayBlock(path: string, value: unknown): string {
  if (fieldKey(path) === "recipe/steps" && Array.isArray(value)) {
    return value.map((step, i) => `${i + 1}. ${scalar(step)}`).join("\n");
  }
  return displayValue(value);
}
