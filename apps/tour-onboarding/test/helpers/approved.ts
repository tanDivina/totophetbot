import { readFileSync } from "node:fs";
import {
  addItem,
  approveSession,
  change,
  checkRecord,
  createSession,
  loadSchema,
  skip,
  type FieldPath,
  type Session,
  type Source,
} from "@totophetbot/skeleton";

export const schema = loadSchema(
  JSON.parse(readFileSync(new URL("../../schema.json", import.meta.url), "utf8")) as unknown,
);

export const SOURCE: Source = { kind: "reply", turn: 0, quote: "test reply" };
export const APPROVED_AT = "2026-12-01T00:00:00.000Z";

export interface BuildOptions {
  language?: string;
  /** Number of tours in the session. Default 1. */
  tours?: number;
  /** Fields to confirm, by path. */
  values: Record<FieldPath, unknown>;
  /** Fields to skip, by path. Every other field stays empty. */
  skipped?: readonly FieldPath[];
}

/** Build a session with the skeleton's own transitions and take it through approval. */
export function approvedSession(options: BuildOptions): Session {
  let session = createSession(schema, { language: options.language ?? "en" });
  for (let i = 1; i < (options.tours ?? 1); i++) session = addItem(session, schema, "/tours");

  const skipped = new Set(options.skipped ?? []);
  for (const info of schema.fields(session)) {
    if (Object.hasOwn(options.values, info.path)) {
      session = change(session, info.path, options.values[info.path], SOURCE);
    } else if (skipped.has(info.path)) {
      session = skip(session, info.path);
    }
  }

  session = checkRecord(session, schema);
  if (session.step !== "approval") {
    // A test builder bug, not a product failure. The message names paths, never values.
    throw new Error(
      `test session did not reach approval (step ${session.step}, invalid: ${Object.keys(session.invalid).join(", ")})`,
    );
  }
  // The skeleton computes the content hash itself, so the export guard accepts this approval.
  return approveSession(session, schema, APPROVED_AT);
}

// A fictional operator. Not a real business.
export const OPERATOR_VALUES: Record<FieldPath, unknown> = {
  "/operator/businessName": "Sendero Verde Tours",
  "/operator/contact": "WhatsApp +593 99 000 0000",
  "/operator/languagesSpoken": ["Spanish", "English"],
  "/operator/paymentMethods": ["Cash", "Bank transfer"],
};

/** Every field of one tour, confirmed. Keys are paths for tour `i`. */
export function fullTourValues(i: number, name = "Sunrise walk to the waterfall"): Record<FieldPath, unknown> {
  const p = (suffix: string): string => `/tours/${i}/${suffix}`;
  return {
    [p("name")]: name,
    [p("description")]: "A guided walk through cloud forest to a 40 metre waterfall, with breakfast on the rocks.",
    [p("durationMinutes")]: 180,
    [p("days")]: ["monday", "wednesday", "saturday"],
    [p("startTimes")]: ["06:30"],
    [p("meetingPoint/place")]: "In front of the church in the main square",
    [p("meetingPoint/directions")]: "https://maps.app.goo.gl/example",
    [p("pickupOptions")]: ["Free pickup from hotels in the town centre"],
    [p("pricePerPerson")]: 35,
    [p("currency")]: "USD",
    [p("childrenPolicy")]: "Under 5 free, ages 5 to 12 pay half, minimum age 5",
    [p("minGroup")]: 2,
    [p("maxGroup")]: 8,
    [p("included")]: ["Guide", "Entrance fee", "Breakfast"],
    [p("notIncluded")]: ["Lunch", "Tips"],
    [p("whatToBring")]: ["Water", "Sun hat"],
    [p("fitnessNotes")]: "Easy walk, not wheelchair accessible",
    [p("weatherPolicy")]: "If it rains hard we move the tour to the next day.",
    [p("cancellationPolicy")]: "Free cancellation up to 24 hours before the start.",
  };
}

export function fullSession(language = "en"): Session {
  return approvedSession({ language, values: { ...OPERATOR_VALUES, ...fullTourValues(0) } });
}
