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
import { oneLine, readListing, type OperatorData, type TourData } from "./listing.js";

export interface WhatsAppText {
  /** Index in the record's `tours` array. */
  index: number;
  /** The tour name, or a numbered fallback when the name was skipped. For a button label. */
  tour: string;
  /** Plain text, ready to paste into a chat. */
  text: string;
}

/**
 * One tour as plain text. The template adds no Markdown characters (asterisks, underscores,
 * hash signs, brackets): one fact per line, blank lines between blocks. Values are the person's
 * own words and are copied as they are.
 */
export function whatsAppForTour(operator: OperatorData, tour: TourData, position: number, lang: Lang): string {
  const l = LABELS[lang];
  const blocks: string[][] = [];

  const head: string[] = [oneLine(tour.name ?? l.tourFallback(position))];
  if (tour.description !== undefined) head.push(tour.description.trim());
  blocks.push(head);

  const facts: string[] = [];
  const fact = (label: string, value: string | undefined): void => {
    if (value !== undefined) facts.push(`${label}: ${value}`);
  };
  fact(l.duration, durationText(tour, lang));
  fact(l.days, daysText(tour, lang));
  fact(l.startInline, startTimesText(tour));
  const { place, directions } = meetingParts(tour);
  fact(
    l.meetAt,
    place !== undefined && directions !== undefined
      ? sentence(place, directions)
      : place !== undefined
        ? oneLine(place)
        : directions !== undefined
          ? oneLine(directions)
          : undefined,
  );
  fact(l.pickup, tour.pickupOptions ? joinList(tour.pickupOptions) : undefined);
  fact(l.price, priceText(tour, lang));
  fact(l.currency, currencyOnlyText(tour));
  fact(l.children, tour.childrenPolicy === undefined ? undefined : oneLine(tour.childrenPolicy));
  const group = groupText(tour, lang);
  if (group) fact(l[group.label], group.value);
  fact(l.includesInline, tour.included ? joinList(tour.included) : undefined);
  fact(l.notIncluded, tour.notIncluded ? joinList(tour.notIncluded) : undefined);
  fact(l.bringInline, tour.whatToBring ? joinList(tour.whatToBring) : undefined);
  fact(l.goodToKnow, tour.fitnessNotes === undefined ? undefined : oneLine(tour.fitnessNotes));
  if (facts.length > 0) blocks.push(facts);

  const policies: string[] = [];
  if (tour.weatherPolicy !== undefined) policies.push(`${l.weather}: ${oneLine(tour.weatherPolicy)}`);
  if (tour.cancellationPolicy !== undefined) policies.push(`${l.cancellation}: ${oneLine(tour.cancellationPolicy)}`);
  if (policies.length > 0) blocks.push(policies);

  const contact: string[] = [];
  const book = l.bookWith(
    operator.businessName === undefined ? undefined : oneLine(operator.businessName),
    operator.contact === undefined ? undefined : oneLine(operator.contact),
  );
  if (book !== undefined) contact.push(book);
  if (operator.languagesSpoken) contact.push(`${l.languages}: ${joinList(operator.languagesSpoken)}`);
  if (operator.paymentMethods) contact.push(`${l.payment}: ${joinList(operator.paymentMethods)}`);
  if (contact.length > 0) blocks.push(contact);

  return blocks.map((b) => b.join("\n")).join("\n\n") + "\n";
}

/** One WhatsApp text per tour that has at least one confirmed field. */
export function exportWhatsApp(
  session: Session,
  schema: LoadedSchema,
  lang: Lang = languageOf(session.language),
): WhatsAppText[] {
  const listing = readListing(approvedRecord(session, schema));
  return listing.tours.map(({ index, tour }, position) => ({
    index,
    tour: oneLine(tour.name ?? LABELS[lang].tourFallback(position + 1)),
    text: whatsAppForTour(listing.operator, tour, position + 1, lang),
  }));
}
