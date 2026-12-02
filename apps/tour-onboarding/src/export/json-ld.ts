import type { LoadedSchema, Session } from "@totophetbot/skeleton";
import { approvedRecord } from "./guard.js";
import { isUrl, oneLine, readListing, type OperatorData, type TourData } from "./listing.js";

export type JsonLd = Record<string, unknown>;

/**
 * The only property names the output may contain, per object type. Everything here is defined
 * by schema.org on `TouristTrip` (through `Trip` and `Thing`) or on the nested type. Tests check
 * the output against this table.
 */
export const ALLOWED_JSON_LD_KEYS = {
  TouristTrip: ["@context", "@type", "name", "description", "departureTime", "tripOrigin", "offers", "provider"],
  Place: ["@type", "name", "description", "hasMap"],
  Offer: ["@type", "price", "priceCurrency"],
  Organization: ["@type", "name", "email", "telephone", "knowsLanguage"],
} as const;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?\d[\d ()\-.]{5,}$/;

function origin(tour: TourData): JsonLd | undefined {
  if (tour.meetingPlace === undefined && tour.meetingDirections === undefined) return undefined;
  const place: JsonLd = { "@type": "Place" };
  if (tour.meetingPlace !== undefined) place["name"] = oneLine(tour.meetingPlace);
  if (tour.meetingDirections !== undefined) {
    const directions = oneLine(tour.meetingDirections);
    if (isUrl(directions)) place["hasMap"] = directions;
    else place["description"] = directions;
  }
  return place;
}

function offer(tour: TourData): JsonLd | undefined {
  if (tour.pricePerPerson === undefined) return undefined;
  const o: JsonLd = { "@type": "Offer", price: tour.pricePerPerson };
  if (tour.currency !== undefined) o["priceCurrency"] = tour.currency;
  return o;
}

function provider(operator: OperatorData): JsonLd | undefined {
  const p: JsonLd = { "@type": "Organization" };
  if (operator.businessName !== undefined) p["name"] = oneLine(operator.businessName);
  // Contact is free text. Only a bare email or a bare phone number goes into a typed property.
  const contact = operator.contact === undefined ? undefined : oneLine(operator.contact);
  if (contact !== undefined && EMAIL.test(contact)) p["email"] = contact;
  else if (contact !== undefined && PHONE.test(contact)) p["telephone"] = contact;
  if (operator.languagesSpoken) p["knowsLanguage"] = operator.languagesSpoken.map(oneLine);
  return Object.keys(p).length > 1 ? p : undefined;
}

/** One `TouristTrip` object. A property is written only when its field exists in the record. */
export function jsonLdForTour(operator: OperatorData, tour: TourData): JsonLd {
  const trip: JsonLd = { "@context": "https://schema.org", "@type": "TouristTrip" };
  if (tour.name !== undefined) trip["name"] = oneLine(tour.name);
  if (tour.description !== undefined) trip["description"] = tour.description.trim();
  if (tour.startTimes) trip["departureTime"] = tour.startTimes.length === 1 ? tour.startTimes[0] : [...tour.startTimes];
  const from = origin(tour);
  if (from) trip["tripOrigin"] = from;
  const price = offer(tour);
  if (price) trip["offers"] = price;
  const org = provider(operator);
  if (org) trip["provider"] = org;
  return trip;
}

/** One `TouristTrip` per tour that has at least one confirmed field. */
export function exportJsonLd(session: Session, schema: LoadedSchema): JsonLd[] {
  const listing = readListing(approvedRecord(session, schema));
  return listing.tours.map(({ tour }) => jsonLdForTour(listing.operator, tour));
}
