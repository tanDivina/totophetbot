import type { FieldPath, LoadedSchema, Session } from "@totophetbot/skeleton";
import type { Lang } from "../labels.js";
import { displayBlock, fieldKey, fieldName, oneLine } from "./fields.js";

// Row helpers for the web skin: which answers exist, how they are grouped, and how a label or
// value reads in the session language. Pure, and they never change a value.

/** A confirmed or skipped field. The shape of a skeleton `SummaryRow`, so both can be grouped. */
export interface AnswerRow {
  path: FieldPath;
  status: "confirmed" | "skipped";
  value?: unknown;
}

/** Every confirmed and skipped field of the session, in ask order. */
export function answeredRows(session: Session, schema: LoadedSchema): AnswerRow[] {
  const rows: AnswerRow[] = [];
  for (const info of schema.fields(session)) {
    const state = session.fields[info.path];
    if (state?.status === "confirmed") rows.push({ path: info.path, status: "confirmed", value: state.value });
    else if (state?.status === "skipped") rows.push({ path: info.path, status: "skipped" });
  }
  return rows;
}

export interface GroupedRows<T> {
  /** The dish: its name, who taught it, when, and how many it feeds. */
  dish: T[];
  /** One group per ingredient, in ingredient order. */
  ingredients: { index: number; rows: T[] }[];
  /** The steps and everything after them: story, when it is made, tips, photo caption. */
  more: T[];
}

const DISH_KEYS = new Set(["recipe/dishName", "recipe/taughtBy", "recipe/taughtWhen", "recipe/servings"]);

/** Split rows into the dish rows, one group per ingredient, and the rest. Each keeps its order. */
export function groupRows<T extends { path: FieldPath }>(rows: readonly T[]): GroupedRows<T> {
  const dish: T[] = [];
  const more: T[] = [];
  const byIngredient = new Map<number, T[]>();
  for (const row of rows) {
    const match = /^\/recipe\/ingredients\/(\d+)\//.exec(row.path);
    if (match?.[1] !== undefined) {
      const index = Number(match[1]);
      const list = byIngredient.get(index) ?? [];
      list.push(row);
      byIngredient.set(index, list);
    } else if (DISH_KEYS.has(fieldKey(row.path))) {
      dish.push(row);
    } else {
      more.push(row);
    }
  }
  const ingredients = [...byIngredient.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([index, list]) => ({ index, rows: list }));
  return { dish, ingredients, more };
}

/** The ingredient's confirmed name, if there is one. */
export function ingredientName(rows: readonly AnswerRow[]): string | undefined {
  const row = rows.find((r) => r.status === "confirmed" && fieldKey(r.path) === "recipe/ingredients/name");
  return typeof row?.value === "string" && row.value.trim() !== "" ? oneLine(row.value) : undefined;
}

const capitalize = (text: string): string => (text === "" ? text : text.charAt(0).toUpperCase() + text.slice(1));

/** "Your own words for the amount", from the field's name in the session language. */
export function rowLabel(path: FieldPath, lang: Lang): string {
  return capitalize(fieldName(path, lang));
}

/** A stored value as the person reads it. Skipped rows have no value. */
export function rowValue(row: AnswerRow): string | undefined {
  return row.status === "confirmed" ? displayBlock(row.path, row.value) : undefined;
}

export interface Progress {
  done: number;
  total: number;
}

/** Required fields that are confirmed or skipped, out of all required fields known so far. */
export function progressOf(session: Session, schema: LoadedSchema): Progress {
  let done = 0;
  let total = 0;
  for (const info of schema.fields(session)) {
    if (!info.required) continue;
    total += 1;
    const status = session.fields[info.path]?.status;
    if (status === "confirmed" || status === "skipped") done += 1;
  }
  return { done, total };
}
