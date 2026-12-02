import { LABELS, formatNumber, isWeekday, type Lang } from "../labels.js";
import { oneLine } from "../export/listing.js";

// Field names and value display for the interview text. The schema `title` is English only,
// so the Spanish interview needs its own names. Keys are field paths without array indexes.

/** "/tours/2/meetingPoint/place" becomes "tours/meetingPoint/place". */
export function fieldKey(path: string): string {
  return path
    .split("/")
    .filter((segment) => segment !== "" && !/^\d+$/.test(segment))
    .join("/");
}

const NAMES: Record<Lang, Record<string, string>> = {
  en: {
    "operator/businessName": "business name",
    "operator/contact": "contact for bookings",
    "operator/languagesSpoken": "languages spoken on tours",
    "operator/paymentMethods": "payment methods",
    "tours/name": "tour name",
    "tours/description": "short description",
    "tours/durationMinutes": "duration",
    "tours/days": "days",
    "tours/startTimes": "start times",
    "tours/meetingPoint/place": "meeting place",
    "tours/meetingPoint/directions": "directions to the meeting place",
    "tours/pickupOptions": "pickup options",
    "tours/pricePerPerson": "price per person",
    "tours/currency": "currency",
    "tours/childrenPolicy": "rules for children",
    "tours/minGroup": "smallest group",
    "tours/maxGroup": "largest group",
    "tours/included": "what is included",
    "tours/notIncluded": "what is not included",
    "tours/whatToBring": "what to bring",
    "tours/fitnessNotes": "fitness and accessibility notes",
    "tours/weatherPolicy": "weather policy",
    "tours/cancellationPolicy": "cancellation policy",
  },
  es: {
    "operator/businessName": "nombre del negocio",
    "operator/contact": "contacto para reservas",
    "operator/languagesSpoken": "idiomas de los tours",
    "operator/paymentMethods": "formas de pago",
    "tours/name": "nombre del tour",
    "tours/description": "descripción corta",
    "tours/durationMinutes": "duración",
    "tours/days": "días",
    "tours/startTimes": "horarios de salida",
    "tours/meetingPoint/place": "lugar de encuentro",
    "tours/meetingPoint/directions": "indicaciones para llegar al lugar de encuentro",
    "tours/pickupOptions": "opciones de recogida",
    "tours/pricePerPerson": "precio por persona",
    "tours/currency": "moneda",
    "tours/childrenPolicy": "reglas para niños",
    "tours/minGroup": "grupo mínimo",
    "tours/maxGroup": "grupo máximo",
    "tours/included": "lo que incluye",
    "tours/notIncluded": "lo que no incluye",
    "tours/whatToBring": "qué traer",
    "tours/fitnessNotes": "notas de exigencia física y accesibilidad",
    "tours/weatherPolicy": "política de mal tiempo",
    "tours/cancellationPolicy": "política de cancelación",
  },
};

/** Every field key that has a name, so a test can check the table against the schema. */
export const FIELD_KEYS: readonly string[] = Object.keys(NAMES.en);

/** A short name for a field, as a plain noun phrase to use inside a sentence. */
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
 * A stored value as text for the person: minutes as hours, weekday names in their language,
 * group sizes as people. It only changes how a value looks, never the stored value.
 */
export function displayValue(path: string, value: unknown, lang: Lang): string {
  const key = fieldKey(path);
  const l = LABELS[lang];
  if (key === "tours/durationMinutes" && typeof value === "number") return l.formatDuration(value);
  if (key === "tours/days" && Array.isArray(value)) {
    return value.map((d) => (typeof d === "string" && isWeekday(d) ? l.weekdays[d] : scalar(d, lang))).join(", ");
  }
  if ((key === "tours/minGroup" || key === "tours/maxGroup") && typeof value === "number") return l.people(value);
  if (Array.isArray(value)) return value.map((item) => scalar(item, lang)).join(", ");
  return scalar(value, lang);
}
