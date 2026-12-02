import {
  LABELS,
  formatDate,
  formatList,
  formatNumber,
  isPestKind,
  isSeverity,
  isUnit,
  isWeatherSummary,
  isWorkType,
  oneLine,
  type Lang,
} from "../labels.js";

// Field names and value display for the interview text. The schema `title` holds both languages
// in one string, so the interview needs its own names. Keys are field paths without array indexes.

/** "/plots/2/harvest/0/amount" becomes "plots/harvest/amount". */
export function fieldKey(path: string): string {
  return path
    .split("/")
    .filter((segment) => segment !== "" && !/^\d+$/.test(segment))
    .join("/");
}

// Each name is a noun phrase with its article, to use inside a sentence.
const NAMES: Record<Lang, Record<string, string>> = {
  es: {
    reportDate: "la fecha del informe",
    "plots/name": "el nombre del lote",
    "plots/work": "el trabajo hecho en el lote",
    "plots/workNotes": "las notas del trabajo",
    "plots/harvest/crop": "el cultivo cosechado",
    "plots/harvest/amount": "la cantidad cosechada",
    "plots/harvest/unit": "la unidad de la cosecha",
    "pests/plot": "el lote de la plaga o enfermedad",
    "pests/kind": "el tipo (plaga o enfermedad)",
    "pests/name": "el nombre de la plaga o enfermedad",
    "pests/severity": "la gravedad",
    "pests/notes": "las notas sobre la plaga o enfermedad",
    "weather/summary": "el clima del día",
    "weather/notes": "las notas del clima",
    "workers/name": "el nombre de la persona que trabajó",
    "workers/hours": "las horas de trabajo",
    "inputs/name": "el insumo",
    "inputs/amount": "la cantidad del insumo",
    "inputs/unit": "la unidad del insumo",
    "inputs/plot": "el lote donde se usó el insumo",
    problems: "los problemas del día",
    nextActions: "las próximas acciones",
  },
  en: {
    reportDate: "the report date",
    "plots/name": "the plot name",
    "plots/work": "the work done in the plot",
    "plots/workNotes": "the work notes",
    "plots/harvest/crop": "the harvested crop",
    "plots/harvest/amount": "the harvest amount",
    "plots/harvest/unit": "the harvest unit",
    "pests/plot": "the plot with the pest or disease",
    "pests/kind": "the kind (pest or disease)",
    "pests/name": "the name of the pest or disease",
    "pests/severity": "the severity",
    "pests/notes": "the notes about the pest or disease",
    "weather/summary": "the weather of the day",
    "weather/notes": "the weather notes",
    "workers/name": "the name of the worker",
    "workers/hours": "the hours worked",
    "inputs/name": "the input",
    "inputs/amount": "the input amount",
    "inputs/unit": "the input unit",
    "inputs/plot": "the plot where the input was used",
    problems: "the problems of the day",
    nextActions: "the next actions",
  },
};

/** Every field key that has a name, so a test can check the table against the schema. */
export const FIELD_KEYS: readonly string[] = Object.keys(NAMES.es);

/** A short name for a field, as a noun phrase to use inside a sentence. */
export function fieldName(path: string, lang: Lang): string {
  const key = fieldKey(path);
  return NAMES[lang][key] ?? key.split("/").pop() ?? path;
}

function scalar(value: unknown, lang: Lang): string {
  if (typeof value === "number") return formatNumber(value, lang);
  if (typeof value === "string") return oneLine(value);
  return String(value);
}

/**
 * A stored value as text for the person: a date as words, an enum value as its label in their
 * language, hours with the word "horas". It only changes how a value looks, never the stored value.
 */
export function displayValue(path: string, value: unknown, lang: Lang): string {
  const key = fieldKey(path);
  const l = LABELS[lang];
  if (key === "reportDate" && typeof value === "string") return formatDate(value, lang);
  if (key === "plots/work" && Array.isArray(value)) {
    return formatList(
      value.map((w) => (isWorkType(w) ? l.workTypes[w] : scalar(w, lang))),
      lang,
    );
  }
  if ((key === "plots/harvest/unit" || key === "inputs/unit") && isUnit(value)) return l.units[value].other;
  if (key === "pests/kind" && isPestKind(value)) return l.pestKinds[value];
  if (key === "pests/severity" && isSeverity(value)) return l.severities[value];
  if (key === "weather/summary" && isWeatherSummary(value)) return l.weather[value];
  if (key === "workers/hours" && typeof value === "number") return l.hoursText(value);
  if (Array.isArray(value)) return value.map((item) => scalar(item, lang)).join(", ");
  return scalar(value, lang);
}
