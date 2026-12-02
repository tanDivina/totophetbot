import { buildRecord, type FieldPath, type Session } from "@totophetbot/skeleton";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  ALLOWED_JSON_LD_KEYS,
  exportJson,
  exportJsonLd,
  exportMarkdown,
  exportMarkdownListings,
  exportWhatsApp,
} from "../src/export/index.js";
import { LABELS, WEEKDAYS, formatNumber, type Lang } from "../src/labels.js";
import { approvedSession, schema } from "./helpers/approved.js";

// Property: for any approved session, every confirmed field appears in the export and no
// skipped (or never asked) field does. Sessions are built with the skeleton's own transitions.
//
// Text values carry a unique token (`zq<slot>t<tour>q`), so "does not appear" can be checked
// for a field whose value would otherwise be a common word. Numbers, days and times are
// checked through their label line instead.

// ---------------------------------------------------------------- the model

const TOUR_SLOTS = [
  "name",
  "description",
  "duration",
  "days",
  "times",
  "place",
  "directions",
  "pickup",
  "price",
  "currency",
  "children",
  "min",
  "max",
  "included",
  "notincluded",
  "bring",
  "fitness",
  "weather",
  "cancellation",
] as const;
type TourSlot = (typeof TOUR_SLOTS)[number];

const TOUR_PATH: Record<TourSlot, string> = {
  name: "name",
  description: "description",
  duration: "durationMinutes",
  days: "days",
  times: "startTimes",
  place: "meetingPoint/place",
  directions: "meetingPoint/directions",
  pickup: "pickupOptions",
  price: "pricePerPerson",
  currency: "currency",
  children: "childrenPolicy",
  min: "minGroup",
  max: "maxGroup",
  included: "included",
  notincluded: "notIncluded",
  bring: "whatToBring",
  fitness: "fitnessNotes",
  weather: "weatherPolicy",
  cancellation: "cancellationPolicy",
};

// Required in schema.json. A required field can be skipped, but cannot stay empty at approval.
const TOUR_REQUIRED: ReadonlySet<TourSlot> = new Set<TourSlot>([
  "name",
  "description",
  "duration",
  "days",
  "times",
  "place",
  "directions",
  "price",
  "currency",
  "min",
  "max",
  "included",
  "weather",
  "cancellation",
]);

/** Slots whose value is one string. `directions` is added below because it may be a URL. */
const TEXT_SLOTS: readonly TourSlot[] = [
  "name",
  "description",
  "place",
  "directions",
  "children",
  "fitness",
  "weather",
  "cancellation",
];
const LIST_SLOTS: readonly TourSlot[] = ["pickup", "included", "notincluded", "bring"];

const OP_SLOTS = ["business", "contact", "languages", "payment"] as const;
type OpSlot = (typeof OP_SLOTS)[number];
const OP_PATH: Record<OpSlot, FieldPath> = {
  business: "/operator/businessName",
  contact: "/operator/contact",
  languages: "/operator/languagesSpoken",
  payment: "/operator/paymentMethods",
};

type Status = "confirmed" | "skipped" | "empty";
type ValueOf<A> = A extends fc.Arbitrary<infer T> ? T : never;

// ---------------------------------------------------------------- generators

const pad = (n: number): string => String(n).padStart(2, "0");
const statusArb = fc.constantFrom<Status>("confirmed", "skipped", "empty");
const wordArb = fc
  .array(fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz".split("")), { minLength: 3, maxLength: 8 })
  .map((letters) => letters.join(""));
const timeArb = fc
  .tuple(fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 }))
  .map(([h, m]) => `${pad(h)}:${pad(m)}`);
const CURRENCIES = ["USD", "EUR", "COP", "PEN"] as const;

const tourPlanArb = fc.record({
  status: fc.record(
    Object.fromEntries(TOUR_SLOTS.map((s) => [s, statusArb])) as Record<TourSlot, fc.Arbitrary<Status>>,
  ),
  word: wordArb,
  duration: fc.integer({ min: 1, max: 2000 }),
  days: fc.subarray([...WEEKDAYS], { minLength: 1 }),
  times: fc.uniqueArray(timeArb, { minLength: 1, maxLength: 3 }),
  priceCents: fc.integer({ min: 1, max: 2_000_000 }),
  currency: fc.constantFrom(...CURRENCIES),
  min: fc.integer({ min: 1, max: 20 }),
  extra: fc.nat(30),
  listLength: fc.integer({ min: 1, max: 3 }),
  directionsIsUrl: fc.boolean(),
});
type TourPlan = ValueOf<typeof tourPlanArb>;

const planArb = fc.record({
  language: fc.constantFrom<Lang>("en", "es"),
  word: wordArb,
  listLength: fc.integer({ min: 1, max: 3 }),
  operator: fc.record(
    Object.fromEntries(OP_SLOTS.map((s) => [s, statusArb])) as Record<OpSlot, fc.Arbitrary<Status>>,
  ),
  tours: fc.array(tourPlanArb, { minLength: 1, maxLength: 3 }),
});
type Plan = ValueOf<typeof planArb>;

// ---------------------------------------------------------------- plan to session

/** Token for a text slot. Unique per tour and slot, letters and digits only. */
const token = (tour: number, slot: TourSlot): string => `zq${slot}t${tour}q`;
const opToken = (slot: OpSlot): string => `zqop${slot}q`;

/** A required field cannot stay empty at approval, so "empty" becomes "skipped" for it. */
const effective = (status: Status, required: boolean): Status =>
  status === "empty" && required ? "skipped" : status;

interface TourModel {
  status: Record<TourSlot, Status>;
  value: Record<TourSlot, unknown>;
}

function tourModel(index: number, plan: TourPlan): TourModel {
  const status = Object.fromEntries(
    TOUR_SLOTS.map((s) => [s, effective(plan.status[s], TOUR_REQUIRED.has(s))]),
  ) as Record<TourSlot, Status>;
  // Known skeleton gap (reported with this task): when a whole required object such as
  // `meetingPoint` is absent, `checkRecord` flags the confirmed leaves of the nearest ancestor
  // and approval is blocked. Keep the object present by always confirming one of its fields.
  if (status.place !== "confirmed" && status.directions !== "confirmed") status.place = "confirmed";
  const text = (slot: TourSlot): string => `${token(index, slot)} ${plan.word}`;
  const list = (slot: TourSlot): string[] =>
    Array.from({ length: plan.listLength }, (_, k) => `${token(index, slot)}${k} ${plan.word}`);
  const value: Record<TourSlot, unknown> = {
    name: text("name"),
    description: text("description"),
    duration: plan.duration,
    days: plan.days,
    times: plan.times,
    place: text("place"),
    directions: plan.directionsIsUrl ? `https://maps.example.com/${token(index, "directions")}` : text("directions"),
    pickup: list("pickup"),
    price: plan.priceCents / 100,
    currency: plan.currency,
    children: text("children"),
    min: plan.min,
    max: plan.min + plan.extra,
    included: list("included"),
    notincluded: list("notincluded"),
    bring: list("bring"),
    fitness: text("fitness"),
    weather: text("weather"),
    cancellation: text("cancellation"),
  };
  return { status, value };
}

interface OperatorModel {
  status: Record<OpSlot, Status>;
  value: Record<OpSlot, unknown>;
}

function operatorModel(plan: Plan): OperatorModel {
  const status = Object.fromEntries(
    OP_SLOTS.map((s) => [s, effective(plan.operator[s], true)]),
  ) as Record<OpSlot, Status>;
  const list = (slot: OpSlot): string[] =>
    Array.from({ length: plan.listLength }, (_, k) => `${opToken(slot)}${k} ${plan.word}`);
  const value: Record<OpSlot, unknown> = {
    business: `${opToken("business")} ${plan.word}`,
    contact: `${opToken("contact")} ${plan.word}`,
    languages: list("languages"),
    payment: list("payment"),
  };
  return { status, value };
}

interface Built {
  session: Session;
  lang: Lang;
  operator: OperatorModel;
  tours: TourModel[];
}

function build(plan: Plan): Built {
  const operator = operatorModel(plan);
  const tours = plan.tours.map((t, i) => tourModel(i, t));
  const values: Record<FieldPath, unknown> = {};
  const skipped: FieldPath[] = [];
  const place = (status: Status, path: FieldPath, value: unknown): void => {
    if (status === "confirmed") values[path] = value;
    else if (status === "skipped") skipped.push(path);
  };
  for (const slot of OP_SLOTS) place(operator.status[slot], OP_PATH[slot], operator.value[slot]);
  tours.forEach((tour, i) => {
    for (const slot of TOUR_SLOTS) place(tour.status[slot], `/tours/${i}/${TOUR_PATH[slot]}`, tour.value[slot]);
  });
  const session = approvedSession({ language: plan.language, tours: tours.length, values, skipped });
  return { session, lang: plan.language, operator, tours };
}

const hasContent = (tour: TourModel): boolean => TOUR_SLOTS.some((s) => tour.status[s] === "confirmed");
const confirmed = (tour: TourModel, slot: TourSlot): boolean => tour.status[slot] === "confirmed";

// ---------------------------------------------------------------- checks shared by all text exports

/** Text and list fields: confirmed values appear verbatim, skipped ones leave no trace. */
function checkTokens(out: string, index: number, built: Built): void {
  const tour = built.tours[index] as TourModel;
  for (const slot of TEXT_SLOTS) {
    if (confirmed(tour, slot)) expect(out, `${slot} should appear`).toContain(tour.value[slot] as string);
    else expect(out, `${slot} should not appear`).not.toContain(token(index, slot));
  }
  for (const slot of LIST_SLOTS) {
    if (confirmed(tour, slot)) {
      for (const item of tour.value[slot] as string[]) expect(out, `${slot} item should appear`).toContain(item);
    } else {
      expect(out, `${slot} should not appear`).not.toContain(token(index, slot));
    }
  }
  // Nothing from another tour leaks in.
  built.tours.forEach((_, other) => {
    if (other !== index) expect(out).not.toMatch(new RegExp(`zq[a-z]+t${other}q`));
  });
  // Operator facts, written into every listing.
  for (const slot of OP_SLOTS) {
    if (built.operator.status[slot] === "confirmed") {
      const v = built.operator.value[slot];
      for (const item of Array.isArray(v) ? (v as string[]) : [v as string]) expect(out).toContain(item);
    } else {
      expect(out, `operator ${slot} should not appear`).not.toContain(opToken(slot));
    }
  }
}

// ---------------------------------------------------------------- Markdown

function checkMarkdownLabels(md: string, index: number, built: Built): void {
  const l = LABELS[built.lang];
  const tour = built.tours[index] as TourModel;
  const line = (label: string): string => `- ${label}:`;
  const has = (s: string): boolean => md.includes(s);

  // duration
  if (confirmed(tour, "duration")) {
    expect(md).toContain(`${line(l.duration)} ${l.formatDuration(tour.value.duration as number)}`);
  } else expect(has(line(l.duration))).toBe(false);

  // days
  if (confirmed(tour, "days")) {
    const names = (tour.value.days as (typeof WEEKDAYS)[number][]).map((d) => l.weekdays[d]).join(", ");
    expect(md).toContain(`${line(l.days)} ${names}`);
  } else expect(has(line(l.days))).toBe(false);

  // start times
  if (confirmed(tour, "times")) {
    expect(md).toContain(`${line(l.startTimes)} ${(tour.value.times as string[]).join(", ")}`);
  } else {
    expect(has(line(l.startTimes))).toBe(false);
    expect(md).not.toMatch(/\d\d:\d\d/);
  }

  // meeting point
  expect(has(line(l.meetingPoint))).toBe(confirmed(tour, "place") || confirmed(tour, "directions"));

  // pickup
  expect(has(line(l.pickup))).toBe(confirmed(tour, "pickup"));

  // price and currency
  const priceOk = confirmed(tour, "price");
  const currencyOk = confirmed(tour, "currency");
  if (priceOk) {
    const price = formatNumber(tour.value.price as number, built.lang);
    const expected = l.perPerson(price, currencyOk ? (tour.value.currency as string) : undefined);
    expect(md).toContain(`${line(l.price)} ${expected}`);
  } else expect(has(line(l.price))).toBe(false);
  expect(has(line(l.currency))).toBe(currencyOk && !priceOk);
  if (currencyOk && !priceOk) expect(md).toContain(`${line(l.currency)} ${tour.value.currency as string}`);
  if (!currencyOk) expect(md).not.toMatch(/\b(USD|EUR|COP|PEN)\b/);

  // children
  expect(has(line(l.children))).toBe(confirmed(tour, "children"));

  // group size
  const min = confirmed(tour, "min") ? (tour.value.min as number) : undefined;
  const max = confirmed(tour, "max") ? (tour.value.max as number) : undefined;
  let groupLabel: string | undefined;
  let groupValue = "";
  if (min !== undefined && max !== undefined) {
    groupLabel = l.groupSize;
    groupValue = min === max ? l.people(min) : l.range(min, max);
  } else if (min !== undefined) {
    groupLabel = l.minGroup;
    groupValue = l.people(min);
  } else if (max !== undefined) {
    groupLabel = l.maxGroup;
    groupValue = l.people(max);
  }
  for (const label of [l.groupSize, l.minGroup, l.maxGroup]) {
    expect(has(line(label)), `group label ${label}`).toBe(label === groupLabel);
  }
  if (groupLabel) expect(md).toContain(`${line(groupLabel)} ${groupValue}`);

  // sections and headings
  expect(has(`## ${l.included}`)).toBe(confirmed(tour, "included"));
  expect(has(`## ${l.notIncluded}`)).toBe(confirmed(tour, "notincluded"));
  expect(has(`## ${l.whatToBring}`)).toBe(confirmed(tour, "bring"));
  expect(has(`## ${l.goodToKnow}`)).toBe(
    confirmed(tour, "fitness") || confirmed(tour, "weather") || confirmed(tour, "cancellation"),
  );
  expect(has(`${l.weather}: `)).toBe(confirmed(tour, "weather"));
  expect(has(`${l.cancellation}: `)).toBe(confirmed(tour, "cancellation"));

  // operator block
  const op = built.operator;
  const bookWith = l.bookWith(
    op.status.business === "confirmed" ? (op.value.business as string) : undefined,
    op.status.contact === "confirmed" ? (op.value.contact as string) : undefined,
  );
  if (bookWith === undefined) expect(md).not.toMatch(built.lang === "en" ? /Book/ : /Reserv/);
  else expect(md).toContain(bookWith);
  expect(has(`${l.languages}: `)).toBe(op.status.languages === "confirmed");
  expect(has(`${l.payment}: `)).toBe(op.status.payment === "confirmed");
}

describe("Markdown export, property", () => {
  it("every confirmed field appears in the Markdown export and no skipped field does", () => {
    fc.assert(
      fc.property(planArb, (plan) => {
        const built = build(plan);
        const listings = exportMarkdownListings(built.session, schema, built.lang);

        // One listing per tour that has something confirmed, tagged with its record index.
        const expectedIndexes = built.tours.flatMap((t, i) => (hasContent(t) ? [i] : []));
        expect(listings.map((x) => x.index)).toEqual(expectedIndexes);

        for (const { index, markdown } of listings) {
          checkTokens(markdown, index, built);
          checkMarkdownLabels(markdown, index, built);
        }

        const whole = exportMarkdown(built.session, schema, built.lang);
        if (listings.length > 0) {
          expect(whole).toBe(listings.map((x) => x.markdown).join("\n\n---\n\n"));
        } else {
          // No tour has a confirmed field: the operator's confirmed facts still appear.
          for (const slot of OP_SLOTS) {
            if (built.operator.status[slot] === "confirmed") {
              const v = built.operator.value[slot];
              for (const item of Array.isArray(v) ? (v as string[]) : [v as string]) expect(whole).toContain(item);
            } else {
              expect(whole).not.toContain(opToken(slot));
            }
          }
        }
      }),
      { numRuns: 150 },
    );
  });

  it("is built by code from the record: the same session gives the same text", () => {
    fc.assert(
      fc.property(planArb, (plan) => {
        const built = build(plan);
        expect(exportMarkdown(built.session, schema, built.lang)).toBe(exportMarkdown(built.session, schema, built.lang));
      }),
      { numRuns: 30 },
    );
  });
});

// ---------------------------------------------------------------- the other exports, same sessions

describe("WhatsApp, JSON and JSON-LD exports, property", () => {
  it("WhatsApp text has every confirmed field, no skipped field and no Markdown characters", () => {
    fc.assert(
      fc.property(planArb, (plan) => {
        const built = build(plan);
        const texts = exportWhatsApp(built.session, schema, built.lang);
        const expectedIndexes = built.tours.flatMap((t, i) => (hasContent(t) ? [i] : []));
        expect(texts.map((x) => x.index)).toEqual(expectedIndexes);
        for (const { index, text } of texts) {
          checkTokens(text, index, built);
          expect(text).not.toMatch(/[*_#[\]`]/);
          expect(text.endsWith("\n")).toBe(true);
        }
      }),
      { numRuns: 100 },
    );
  });

  it("JSON is the approved record and carries no skipped value", () => {
    fc.assert(
      fc.property(planArb, (plan) => {
        const built = build(plan);
        const json = exportJson(built.session, schema);
        expect(JSON.parse(json)).toEqual(buildRecord(built.session));
        built.tours.forEach((tour, i) => {
          for (const slot of [...TEXT_SLOTS, ...LIST_SLOTS]) {
            if (!confirmed(tour, slot)) expect(json).not.toContain(token(i, slot));
          }
        });
        for (const slot of OP_SLOTS) {
          if (built.operator.status[slot] !== "confirmed") expect(json).not.toContain(opToken(slot));
        }
      }),
      { numRuns: 100 },
    );
  });

  it("JSON-LD uses only schema.org keys and only confirmed values", () => {
    fc.assert(
      fc.property(planArb, (plan) => {
        const built = build(plan);
        const trips = exportJsonLd(built.session, schema) as Record<string, any>[];
        expect(JSON.parse(JSON.stringify(trips))).toEqual(trips);

        const withContent = built.tours.flatMap((t, i) => (hasContent(t) ? [i] : []));
        expect(trips).toHaveLength(withContent.length);

        trips.forEach((trip, n) => {
          const tour = built.tours[withContent[n] as number] as TourModel;
          expect(trip["@type"]).toBe("TouristTrip");
          const allowed = (type: keyof typeof ALLOWED_JSON_LD_KEYS): readonly string[] => ALLOWED_JSON_LD_KEYS[type];
          for (const key of Object.keys(trip)) expect(allowed("TouristTrip")).toContain(key);
          for (const [key, type] of [
            ["tripOrigin", "Place"],
            ["offers", "Offer"],
            ["provider", "Organization"],
          ] as const) {
            if (trip[key] === undefined) continue;
            for (const inner of Object.keys(trip[key])) expect(allowed(type)).toContain(inner);
          }

          expect(trip["name"] !== undefined).toBe(confirmed(tour, "name"));
          expect(trip["description"] !== undefined).toBe(confirmed(tour, "description"));
          expect(trip["departureTime"] !== undefined).toBe(confirmed(tour, "times"));
          expect(trip["offers"] !== undefined).toBe(confirmed(tour, "price"));
          expect(trip["tripOrigin"] !== undefined).toBe(confirmed(tour, "place") || confirmed(tour, "directions"));
          if (trip["offers"]) {
            expect(typeof trip["offers"].price).toBe("number");
            expect(trip["offers"].priceCurrency !== undefined).toBe(confirmed(tour, "currency"));
          }
          if (confirmed(tour, "name")) expect(trip["name"]).toBe(tour.value.name);
        });
      }),
      { numRuns: 100 },
    );
  });
});
