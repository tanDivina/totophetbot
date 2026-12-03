import { LANGS, type Lang } from "./labels.js";

/** Map a BCP 47 tag to a supported language by its primary subtag. Anything else is English. */
export function languageOf(tag: string | undefined): Lang {
  const primary = (tag ?? "").split("-")[0]?.toLowerCase();
  return primary === "es" ? "es" : "en";
}

/** True only for the two languages the person can pick. Used as the gate before the interview. */
export function isChosenLanguage(value: unknown): value is Lang {
  return typeof value === "string" && (LANGS as readonly string[]).includes(value);
}
