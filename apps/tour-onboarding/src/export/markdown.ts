import type { LoadedSchema, Session } from "@totophetbot/skeleton";
import { LABELS, languageOf, type Lang } from "../labels.js";
import {
  currencyOnlyText,
  daysText,
  durationText,
  groupText,
  joinList,
  meetingParts,
  priceText,
  sentence,
  startTimesText,
} from "./format.js";
import { approvedRecord } from "./guard.js";
import { isUrl, oneLine, readListing, type OperatorData, type TourData } from "./listing.js";

export const LISTING_SEPARATOR = "\n\n---\n\n";

function link(label: string, url: string): string {
  const target = /[()]/.test(url) ? `<${url}>` : url;
  return `[${label}](${target})`;
}

function bullets(heading: string, items: readonly string[] | undefined): string[] {
  if (!items) return [];
  return [`## ${heading}`, "", ...items.map((item) => `- ${oneLine(item)}`), ""];
}

function meetingLine(tour: TourData, lang: Lang): string | undefined {
  const { place, directions } = meetingParts(tour);
  const where =
    directions === undefined
      ? undefined
      : isUrl(directions)
        ? link(LABELS[lang].map, oneLine(directions))
        : oneLine(directions);
  if (place !== undefined && where !== undefined) return sentence(place, where);
  if (place !== undefined) return oneLine(place);
  return where;
}

function operatorLines(operator: OperatorData, lang: Lang): string[] {
  const l = LABELS[lang];
  const out: string[] = [];
  const book = l.bookWith(
    operator.businessName === undefined ? undefined : oneLine(operator.businessName),
    operator.contact === undefined ? undefined : oneLine(operator.contact),
  );
  if (book !== undefined) out.push(book, "");
  if (operator.languagesSpoken) out.push(`${l.languages}: ${joinList(operator.languagesSpoken)}`, "");
  if (operator.paymentMethods) out.push(`${l.payment}: ${joinList(operator.paymentMethods)}`, "");
  return out;
}

/** One listing in Markdown. A line is printed only when its field exists in the record. */
export function markdownForTour(operator: OperatorData, tour: TourData, position: number, lang: Lang): string {
  const l = LABELS[lang];
  const out: string[] = [`# ${oneLine(tour.name ?? l.tourFallback(position))}`, ""];
  if (tour.description !== undefined) out.push(tour.description.trim(), "");

  const facts: string[] = [];
  const fact = (label: string, value: string | undefined): void => {
    if (value !== undefined) facts.push(`- ${label}: ${value}`);
  };
  fact(l.duration, durationText(tour, lang));
  fact(l.days, daysText(tour, lang));
  fact(l.startTimes, startTimesText(tour));
  fact(l.meetingPoint, meetingLine(tour, lang));
  fact(l.pickup, tour.pickupOptions ? joinList(tour.pickupOptions) : undefined);
  fact(l.price, priceText(tour, lang));
  fact(l.currency, currencyOnlyText(tour));
  fact(l.children, tour.childrenPolicy === undefined ? undefined : oneLine(tour.childrenPolicy));
  const group = groupText(tour, lang);
  if (group) fact(l[group.label], group.value);
  if (facts.length > 0) out.push(...facts, "");

  out.push(...bullets(l.included, tour.included));
  out.push(...bullets(l.notIncluded, tour.notIncluded));
  out.push(...bullets(l.whatToBring, tour.whatToBring));

  if (tour.fitnessNotes !== undefined || tour.weatherPolicy !== undefined || tour.cancellationPolicy !== undefined) {
    out.push(`## ${l.goodToKnow}`, "");
    if (tour.fitnessNotes !== undefined) out.push(tour.fitnessNotes.trim(), "");
    if (tour.weatherPolicy !== undefined) out.push(`${l.weather}: ${oneLine(tour.weatherPolicy)}`, "");
    if (tour.cancellationPolicy !== undefined) out.push(`${l.cancellation}: ${oneLine(tour.cancellationPolicy)}`, "");
  }

  out.push(...operatorLines(operator, lang));
  return out.join("\n").trimEnd() + "\n";
}

/** The Markdown listing of every tour, tagged with its index in the record's `tours` array. */
export function exportMarkdownListings(
  session: Session,
  schema: LoadedSchema,
  lang: Lang = languageOf(session.language),
): { index: number; markdown: string }[] {
  const listing = readListing(approvedRecord(session, schema));
  return listing.tours.map(({ index, tour }, position) => ({
    index,
    markdown: markdownForTour(listing.operator, tour, position + 1, lang),
  }));
}

/**
 * All listings in one Markdown document, split by a horizontal rule. If no tour has any
 * confirmed field, the operator's confirmed facts are still written, so nothing confirmed is lost.
 */
export function exportMarkdown(
  session: Session,
  schema: LoadedSchema,
  lang: Lang = languageOf(session.language),
): string {
  const listings = exportMarkdownListings(session, schema, lang);
  if (listings.length > 0) return listings.map((x) => x.markdown).join(LISTING_SEPARATOR);

  const operator = readListing(approvedRecord(session, schema)).operator;
  const lines = operatorLines(operator, lang);
  return lines.length === 0 ? "" : lines.join("\n").trimEnd() + "\n";
}
