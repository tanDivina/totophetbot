// Field labels and fixed phrases per language. Exports use these for everything the code
// writes itself. Free-text values from the person are never translated (design section 3).

export const WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

export type Weekday = (typeof WEEKDAYS)[number];

export function isWeekday(value: string): value is Weekday {
  return (WEEKDAYS as readonly string[]).includes(value);
}

export type Lang = "en" | "es";

export const LANGS: readonly Lang[] = ["en", "es"];

/** Map a BCP 47 tag to a supported language by its primary subtag. Anything else is English. */
export function languageOf(tag: string | undefined): Lang {
  const primary = (tag ?? "").split("-")[0]?.toLowerCase();
  return primary === "es" ? "es" : "en";
}

/** Locale-aware number text, for example `12.5` in English and `12,5` in Spanish. */
export function formatNumber(value: number, lang: Lang): string {
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(value);
}

export interface Labels {
  weekdays: Record<Weekday, string>;
  /** Title for a tour that has no name. */
  tourFallback: (n: number) => string;

  // Fact labels
  duration: string;
  days: string;
  startTimes: string;
  meetingPoint: string;
  pickup: string;
  price: string;
  currency: string;
  children: string;
  groupSize: string;
  minGroup: string;
  maxGroup: string;

  // Section headings and policy labels
  included: string;
  notIncluded: string;
  whatToBring: string;
  goodToKnow: string;
  weather: string;
  cancellation: string;
  payment: string;
  languages: string;
  map: string;

  // WhatsApp labels
  meetAt: string;
  startInline: string;
  includesInline: string;
  bringInline: string;
  book: string;

  // Phrases
  formatDuration: (minutes: number) => string;
  perPerson: (price: string, currency?: string) => string;
  people: (n: number) => string;
  range: (min: number, max: number) => string;
  /** "Book with X: contact" with whichever parts exist. No final period. */
  bookWith: (business?: string, contact?: string) => string | undefined;
}

function durationText(minutes: number, unit: { h: [string, string]; m: [string, string]; and: string }): string {
  const total = Math.max(1, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? unit.h[0] : unit.h[1]}`);
  if (rest > 0) parts.push(`${rest} ${rest === 1 ? unit.m[0] : unit.m[1]}`);
  return parts.join(` ${unit.and} `);
}

const en: Labels = {
  weekdays: {
    monday: "Monday",
    tuesday: "Tuesday",
    wednesday: "Wednesday",
    thursday: "Thursday",
    friday: "Friday",
    saturday: "Saturday",
    sunday: "Sunday",
  },
  tourFallback: (n) => `Tour ${n}`,

  duration: "Duration",
  days: "Days",
  startTimes: "Start times",
  meetingPoint: "Meeting point",
  pickup: "Pickup",
  price: "Price",
  currency: "Currency",
  children: "Children",
  groupSize: "Group size",
  minGroup: "Minimum group",
  maxGroup: "Maximum group",

  included: "Included",
  notIncluded: "Not included",
  whatToBring: "What to bring",
  goodToKnow: "Good to know",
  weather: "Weather",
  cancellation: "Cancellation",
  payment: "Payment",
  languages: "Languages",
  map: "Map",

  meetAt: "Meet at",
  startInline: "Start",
  includesInline: "Includes",
  bringInline: "Bring",
  book: "Book",

  formatDuration: (minutes) =>
    durationText(minutes, { h: ["hour", "hours"], m: ["minute", "minutes"], and: "and" }),
  perPerson: (price, currency) => `${price}${currency ? ` ${currency}` : ""} per person`,
  people: (n) => (n === 1 ? "1 person" : `${n} people`),
  range: (min, max) => `${min} to ${max} people`,
  bookWith: (business, contact) => {
    if (business && contact) return `Book with ${business}: ${contact}`;
    if (business) return `Book with ${business}`;
    if (contact) return `Book: ${contact}`;
    return undefined;
  },
};

const es: Labels = {
  weekdays: {
    monday: "lunes",
    tuesday: "martes",
    wednesday: "miércoles",
    thursday: "jueves",
    friday: "viernes",
    saturday: "sábado",
    sunday: "domingo",
  },
  tourFallback: (n) => `Tour ${n}`,

  duration: "Duración",
  days: "Días",
  startTimes: "Horarios de salida",
  meetingPoint: "Punto de encuentro",
  pickup: "Recogida",
  price: "Precio",
  currency: "Moneda",
  children: "Niños",
  groupSize: "Tamaño del grupo",
  minGroup: "Grupo mínimo",
  maxGroup: "Grupo máximo",

  included: "Incluye",
  notIncluded: "No incluye",
  whatToBring: "Qué traer",
  goodToKnow: "Conviene saber",
  weather: "Mal tiempo",
  cancellation: "Cancelación",
  payment: "Formas de pago",
  languages: "Idiomas",
  map: "Mapa",

  meetAt: "Punto de encuentro",
  startInline: "Salida",
  includesInline: "Incluye",
  bringInline: "Traer",
  book: "Reservas",

  formatDuration: (minutes) =>
    durationText(minutes, { h: ["hora", "horas"], m: ["minuto", "minutos"], and: "y" }),
  perPerson: (price, currency) => `${price}${currency ? ` ${currency}` : ""} por persona`,
  people: (n) => (n === 1 ? "1 persona" : `${n} personas`),
  range: (min, max) => `${min} a ${max} personas`,
  bookWith: (business, contact) => {
    if (business && contact) return `Reserve con ${business}: ${contact}`;
    if (business) return `Reserve con ${business}`;
    if (contact) return `Reservas: ${contact}`;
    return undefined;
  },
};

export const LABELS: Record<Lang, Labels> = { en, es };
