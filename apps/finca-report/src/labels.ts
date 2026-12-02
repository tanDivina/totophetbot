// Field labels and fixed phrases per language. The interview text and the report templates use
// these for everything the code writes itself. Free-text values from the person (plot names,
// worker names, notes) are never translated: translation needs a model, and the report is built
// by code.

export type Lang = "es" | "en";

/** Spanish first, as in the schema hints. */
export const LANGS: readonly Lang[] = ["es", "en"];

/**
 * Map a BCP 47 tag to a supported language by its primary subtag. "en" and "en-US" are English.
 * Anything else, including a missing tag, is Spanish, the same fallback `pickText` uses for a
 * hint map that lists Spanish first.
 */
export function languageOf(tag: string | undefined): Lang {
  const primary = (tag ?? "").split("-")[0]?.toLowerCase();
  return primary === "en" ? "en" : "es";
}

// Fixed lists. They must match the enums in schema.json, and a test checks that they do.
export const WORK_TYPES = ["pruning", "harvest", "weeding", "planting", "fertilising", "other"] as const;
export const UNITS = ["kg", "lb", "quintal", "sack", "unit", "box"] as const;
export const PEST_KINDS = ["pest", "disease"] as const;
export const SEVERITIES = ["low", "medium", "high"] as const;
export const WEATHER_SUMMARIES = ["sunny", "cloudy", "rain", "heavy-rain", "mixed"] as const;

export type WorkType = (typeof WORK_TYPES)[number];
export type Unit = (typeof UNITS)[number];
export type PestKind = (typeof PEST_KINDS)[number];
export type Severity = (typeof SEVERITIES)[number];
export type WeatherSummary = (typeof WEATHER_SUMMARIES)[number];

const includes = <T extends readonly string[]>(list: T, value: unknown): value is T[number] =>
  typeof value === "string" && (list as readonly string[]).includes(value);

export const isWorkType = (value: unknown): value is WorkType => includes(WORK_TYPES, value);
export const isUnit = (value: unknown): value is Unit => includes(UNITS, value);
export const isPestKind = (value: unknown): value is PestKind => includes(PEST_KINDS, value);
export const isSeverity = (value: unknown): value is Severity => includes(SEVERITIES, value);
export const isWeatherSummary = (value: unknown): value is WeatherSummary => includes(WEATHER_SUMMARIES, value);

export interface UnitLabel {
  one: string;
  other: string;
  /** A short written form used next to a number, such as "kg". */
  short?: string;
}

export interface Labels {
  workTypes: Record<WorkType, string>;
  units: Record<Unit, UnitLabel>;
  pestKinds: Record<PestKind, string>;
  severities: Record<Severity, string>;
  weather: Record<WeatherSummary, string>;

  // Report title and section headings (design section 6)
  reportTitle: (date: string) => string;
  weatherHeading: string;
  plotsHeading: string;
  pestsHeading: string;
  workersHeading: string;
  inputsHeading: string;
  problemsHeading: string;
  nextActionsHeading: string;
  dayTotalsHeading: string;

  // Fact labels inside a section
  work: string;
  notes: string;
  harvest: string;
  severity: string;
  person: string;
  hours: string;
  totalHours: string;
  /** The word before a plot name in a line such as "monilia (enfermedad) en lote alto". */
  inPlot: string;

  /** Start of a report file name, before the date. */
  fileBase: string;

  // Phrases
  plotFallback: (n: number) => string;
  hoursText: (n: number) => string;
  /** "40 kg", "1 saco", "3 sacos". */
  formatAmount: (amount: number, unit: Unit) => string;
}

function amountText(amount: number, unit: UnitLabel, lang: Lang): string {
  const number = formatNumber(amount, lang);
  if (unit.short) return `${number} ${unit.short}`;
  return `${number} ${amount === 1 ? unit.one : unit.other}`;
}

const es: Labels = {
  workTypes: {
    pruning: "poda",
    harvest: "cosecha",
    weeding: "deshierbe",
    planting: "siembra",
    fertilising: "abonado",
    other: "otro trabajo",
  },
  units: {
    kg: { one: "kilo", other: "kilos", short: "kg" },
    lb: { one: "libra", other: "libras", short: "lb" },
    quintal: { one: "quintal", other: "quintales" },
    sack: { one: "saco", other: "sacos" },
    unit: { one: "unidad", other: "unidades" },
    box: { one: "caja", other: "cajas" },
  },
  pestKinds: { pest: "plaga", disease: "enfermedad" },
  severities: { low: "baja", medium: "media", high: "alta" },
  weather: {
    sunny: "soleado",
    cloudy: "nublado",
    rain: "lluvia",
    "heavy-rain": "lluvia fuerte",
    mixed: "mezclado",
  },

  reportTitle: (date) => `Informe de campo: ${date}`,
  weatherHeading: "Clima",
  plotsHeading: "Lotes",
  pestsHeading: "Plagas y enfermedades",
  workersHeading: "Personal",
  inputsHeading: "Insumos",
  problemsHeading: "Problemas",
  nextActionsHeading: "Próximas acciones",
  dayTotalsHeading: "Totales del día",

  work: "Trabajo",
  notes: "Notas",
  harvest: "Cosecha",
  severity: "Gravedad",
  person: "Persona",
  hours: "Horas",
  totalHours: "Total de horas",
  inPlot: "en",

  fileBase: "informe-finca",

  plotFallback: (n) => `Lote ${n}`,
  hoursText: (n) => `${formatNumber(n, "es")} ${n === 1 ? "hora" : "horas"}`,
  formatAmount: (amount, unit) => amountText(amount, es.units[unit], "es"),
};

const en: Labels = {
  workTypes: {
    pruning: "pruning",
    harvest: "harvest",
    weeding: "weeding",
    planting: "planting",
    fertilising: "fertilising",
    other: "other work",
  },
  units: {
    kg: { one: "kilo", other: "kilos", short: "kg" },
    lb: { one: "pound", other: "pounds", short: "lb" },
    quintal: { one: "quintal", other: "quintals" },
    sack: { one: "sack", other: "sacks" },
    unit: { one: "unit", other: "units" },
    box: { one: "box", other: "boxes" },
  },
  pestKinds: { pest: "pest", disease: "disease" },
  severities: { low: "low", medium: "medium", high: "high" },
  weather: {
    sunny: "sunny",
    cloudy: "cloudy",
    rain: "rain",
    "heavy-rain": "heavy rain",
    mixed: "mixed",
  },

  reportTitle: (date) => `Field report: ${date}`,
  weatherHeading: "Weather",
  plotsHeading: "Plots",
  pestsHeading: "Pests and diseases",
  workersHeading: "Workers",
  inputsHeading: "Inputs",
  problemsHeading: "Problems",
  nextActionsHeading: "Next actions",
  dayTotalsHeading: "Day totals",

  work: "Work",
  notes: "Notes",
  harvest: "Harvest",
  severity: "Severity",
  person: "Person",
  hours: "Hours",
  totalHours: "Total hours",
  inPlot: "in",

  fileBase: "field-report",

  plotFallback: (n) => `Plot ${n}`,
  hoursText: (n) => `${formatNumber(n, "en")} ${n === 1 ? "hour" : "hours"}`,
  formatAmount: (amount, unit) => amountText(amount, en.units[unit], "en"),
};

export const LABELS: Record<Lang, Labels> = { es, en };

/** Locale-aware number text, for example `12.5` in English and `12,5` in Spanish. */
export function formatNumber(value: number, lang: Lang): string {
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(value);
}

/** True for a real calendar date written as `YYYY-MM-DD`. */
export function isIsoDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

/**
 * A stored `YYYY-MM-DD` date as long text in the person's language: "14 de marzo de 2026" or
 * "March 14, 2026". Anything that is not a real date comes back unchanged. The date is read as
 * UTC, so the device time zone never moves it a day.
 */
export function formatDate(iso: string, lang: Lang): string {
  if (!isIsoDate(iso)) return iso;
  return new Intl.DateTimeFormat(lang, { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

/** A list as a sentence part: "a y b" in Spanish, "a and b" in English. */
export function formatList(items: readonly string[], lang: Lang): string {
  return new Intl.ListFormat(lang, { style: "long", type: "conjunction" }).format(items);
}

/** Collapse line breaks and repeated spaces, so a stored answer sits inside one sentence. */
export function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
