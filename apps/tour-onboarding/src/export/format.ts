import { LABELS, formatNumber, type Lang } from "../labels.js";
import { oneLine, type TourData } from "./listing.js";

// Small formatters shared by the Markdown and WhatsApp templates. All pure.

export const joinList = (items: readonly string[]): string => items.map(oneLine).join(", ");

/** "a" + "b" as "a. b", without doubling the full stop when "a" already ends a sentence. */
export function sentence(first: string, second: string): string {
  const a = oneLine(first);
  const b = oneLine(second);
  return /[.!?:]$/.test(a) ? `${a} ${b}` : `${a}. ${b}`;
}

export function durationText(tour: TourData, lang: Lang): string | undefined {
  return tour.durationMinutes === undefined ? undefined : LABELS[lang].formatDuration(tour.durationMinutes);
}

export function daysText(tour: TourData, lang: Lang): string | undefined {
  if (!tour.days) return undefined;
  return tour.days.map((d) => LABELS[lang].weekdays[d]).join(", ");
}

export function startTimesText(tour: TourData): string | undefined {
  return tour.startTimes ? tour.startTimes.join(", ") : undefined;
}

/**
 * "35 USD per person". With no price but a currency, returns undefined: the currency alone is
 * reported by `currencyOnlyText` so the confirmed value is still shown.
 */
export function priceText(tour: TourData, lang: Lang): string | undefined {
  if (tour.pricePerPerson === undefined) return undefined;
  return LABELS[lang].perPerson(formatNumber(tour.pricePerPerson, lang), tour.currency);
}

export function currencyOnlyText(tour: TourData): string | undefined {
  return tour.pricePerPerson === undefined ? tour.currency : undefined;
}

export type GroupText =
  | { label: "groupSize" | "minGroup" | "maxGroup"; value: string }
  | undefined;

export function groupText(tour: TourData, lang: Lang): GroupText {
  const { minGroup: min, maxGroup: max } = tour;
  const l = LABELS[lang];
  if (min !== undefined && max !== undefined) {
    return { label: "groupSize", value: min === max ? l.people(min) : l.range(min, max) };
  }
  if (min !== undefined) return { label: "minGroup", value: l.people(min) };
  if (max !== undefined) return { label: "maxGroup", value: l.people(max) };
  return undefined;
}

/** Meeting place and directions as one line. Returns the two parts so a template can link a URL. */
export function meetingParts(tour: TourData): { place?: string; directions?: string } {
  return {
    ...(tour.meetingPlace !== undefined ? { place: tour.meetingPlace } : {}),
    ...(tour.meetingDirections !== undefined ? { directions: tour.meetingDirections } : {}),
  };
}
