import type { LoadedSchema, Session } from "@totophetbot/skeleton";
import { LABELS, type Lang } from "../labels.js";
import { approvedRecord } from "./guard.js";

// The Recipe_Card is built from fixed templates and labels.ts. No model text is written.
// Values are copied as the person confirmed them. A field that is missing, empty or only
// whitespace is left out together with its heading, with no placeholder (R6.6).

function text(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return undefined;
  return value.trim() === "" ? undefined : value;
}

function ingredientLine(item: unknown): string | undefined {
  if (item === null || typeof item !== "object") return undefined;
  const o = item as Record<string, unknown>;
  const name = text(o.name);
  if (name === undefined) return undefined;
  const amount = text(o.amount);
  const unit = text(o.unit);
  const original = text(o.original_words);
  const confirmed = [amount, unit].filter((p): p is string => p !== undefined).join(" ");
  let detail: string | undefined;
  if (original !== undefined && original.trim() !== confirmed.trim()) {
    // Both on one line, the person's own words first (R6.5).
    detail = confirmed === "" ? original : `${original} (${confirmed})`;
  } else if (confirmed !== "") {
    detail = confirmed;
  }
  return detail === undefined ? `- ${name}` : `- ${name}: ${detail}`;
}

/**
 * The Recipe_Card as Markdown, in the session language. Throws the skeleton's ExportError
 * through the guard when the session is not approved or changed since approval, and builds
 * nothing in that case (R6.2).
 */
export function exportCard(session: Session, schema: LoadedSchema, lang: Lang = session.language as Lang): string {
  const l = LABELS[lang];
  const record = approvedRecord(session, schema);
  const r = (record.recipe ?? {}) as Record<string, unknown>;

  const blocks: string[] = [];
  const line = (label: string, value: string | undefined): string | undefined =>
    value === undefined ? undefined : `${label}: ${value}`;

  const dish = text(r.dishName);
  const head = [dish === undefined ? undefined : `# ${dish}`].filter((s): s is string => s !== undefined);
  if (head.length > 0) blocks.push(head.join("\n"));

  const taught = [line(l.taughtBy, text(r.taughtBy)), line(l.taughtWhen, text(r.taughtWhen))].filter(
    (s): s is string => s !== undefined,
  );
  if (taught.length > 0) blocks.push(taught.join("\n"));

  const ingredients = (Array.isArray(r.ingredients) ? r.ingredients : [])
    .map(ingredientLine)
    .filter((s): s is string => s !== undefined);
  if (ingredients.length > 0) blocks.push(`## ${l.ingredients}\n${ingredients.join("\n")}`);

  const steps = (Array.isArray(r.steps) ? r.steps : [])
    .map(text)
    .filter((s): s is string => s !== undefined);
  if (steps.length > 0) blocks.push(`## ${l.steps}\n${steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}`);

  const servings = line(l.servings, text(r.servings));
  if (servings !== undefined) blocks.push(servings);

  const story = text(r.story);
  if (story !== undefined) blocks.push(`## ${l.story}\n${story}`);
  const made = line(l.madeWhen, text(r.madeWhen));
  if (made !== undefined) blocks.push(made);
  const tips = text(r.tips);
  if (tips !== undefined) blocks.push(`## ${l.tips}\n${tips}`);
  const caption = line(l.photoCaption, text(r.photoCaption));
  if (caption !== undefined) blocks.push(caption);

  return `${blocks.join("\n\n")}\n`;
}
