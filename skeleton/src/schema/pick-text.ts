import type { Localized } from "./types.js";

function primary(tag: string): string {
  return (tag.split("-")[0] ?? "").toLowerCase();
}

function isMap<T>(value: Localized<T>): value is Record<string, T> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Resolve a localized hint. A plain value is returned as is. For a map, the first match of:
 * the exact tag (case-insensitive), a key with the same primary language subtag, then the
 * first entry in the map's key order.
 */
export function pickText<T>(value: Localized<T>, language: string): T {
  if (!isMap(value)) return value;
  const entries = Object.entries(value);
  const first = entries[0];
  if (first === undefined) throw new Error("pickText: the language map is empty");

  const wanted = language.toLowerCase();
  const exact = entries.find(([tag]) => tag.toLowerCase() === wanted);
  if (exact) return exact[1];

  const wantedPrimary = primary(language);
  const samePrimary = entries.find(([tag]) => primary(tag) === wantedPrimary);
  if (samePrimary) return samePrimary[1];

  return first[1];
}
