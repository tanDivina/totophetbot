import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadSchema, pickText } from "@totophetbot/skeleton";

const raw: unknown = JSON.parse(
  readFileSync(new URL("../schema.json", import.meta.url), "utf8"),
);

// A fictional operator. Not a real business.
const tour = {
  name: "Sunrise walk to the waterfall",
  description: "A guided walk through cloud forest to a 40 metre waterfall, with breakfast on the rocks.",
  durationMinutes: 180,
  days: ["monday", "wednesday", "saturday"],
  startTimes: ["06:30"],
  meetingPoint: {
    place: "In front of the church in the main square",
    directions: "https://maps.app.goo.gl/example",
  },
  pickupOptions: ["Free pickup from hotels in the town centre"],
  pricePerPerson: 35,
  currency: "USD",
  childrenPolicy: "Under 5 free, ages 5 to 12 pay half, minimum age 5",
  minGroup: 2,
  maxGroup: 8,
  included: ["Guide", "Entrance fee", "Breakfast"],
  weatherPolicy: "If it rains hard we move the tour to the next day.",
  cancellationPolicy: "Free cancellation up to 24 hours before the start.",
};

const record = {
  operator: {
    businessName: "Sendero Verde Tours",
    contact: "WhatsApp +593 99 000 0000",
    languagesSpoken: ["Spanish", "English"],
    paymentMethods: ["Cash", "Bank transfer"],
  },
  tours: [tour],
};

const withTour = (changes: Record<string, unknown>) => ({
  ...record,
  tours: [{ ...tour, ...changes }],
});

describe("tour-onboarding schema", () => {
  const schema = loadSchema(raw);

  it("loads and has a stable id", () => {
    expect(schema.id).toBe("https://totophetbot.dev/schemas/tour-onboarding.json");
  });

  it("accepts a complete record", () => {
    expect(schema.validate(record)).toEqual({ ok: true });
  });

  it("accepts a record with optional fields left out", () => {
    const { pickupOptions: _a, childrenPolicy: _b, ...minimal } = tour;
    expect(schema.validate({ ...record, tours: [minimal] })).toEqual({ ok: true });
  });

  it("accepts maxGroup equal to minGroup", () => {
    expect(schema.validate(withTour({ minGroup: 4, maxGroup: 4 }))).toEqual({ ok: true });
  });

  it("accepts a second tour", () => {
    const second = { ...tour, name: "Coffee farm morning", startTimes: ["09:00", "14:00"] };
    expect(schema.validate({ ...record, tours: [tour, second] })).toEqual({ ok: true });
  });

  it("flags maxGroup when it is smaller than minGroup", () => {
    const result = schema.validate(withTour({ minGroup: 6, maxGroup: 4 }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const issue = result.issues.find((i) => i.keyword === "minimum");
      expect(issue?.fields).toEqual(["/tours/0/maxGroup"]);
    }
  });

  it("checks the group rule on the right array item", () => {
    const bad = { ...tour, minGroup: 6, maxGroup: 4 };
    const result = schema.validate({ ...record, tours: [tour, bad] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.flatMap((i) => i.fields)).toEqual(["/tours/1/maxGroup"]);
    }
  });

  it("checks a single maxGroup value on its own rules only", () => {
    // validateField has no sibling minGroup, so the $data rule is not applied there.
    expect(schema.validateField("/tours/0/maxGroup", 4)).toEqual({ ok: true });
    expect(schema.validateField("/tours/0/maxGroup", 0)).toMatchObject({ ok: false });
  });

  it("rejects a bad currency code, a non-positive price and an invalid start time", () => {
    for (const [changes, path] of [
      [{ currency: "dollars" }, "/tours/0/currency"],
      [{ currency: "usd" }, "/tours/0/currency"],
      [{ pricePerPerson: 0 }, "/tours/0/pricePerPerson"],
      [{ pricePerPerson: -5 }, "/tours/0/pricePerPerson"],
      [{ startTimes: ["25:00"] }, "/tours/0/startTimes/0"],
      [{ startTimes: ["early morning"] }, "/tours/0/startTimes/0"],
    ] as const) {
      const result = schema.validate(withTour(changes));
      expect(result.ok, path).toBe(false);
      if (!result.ok) expect(result.issues.flatMap((i) => i.fields)).toContain(path);
    }
  });

  it("names the missing field when a required one is absent", () => {
    const { cancellationPolicy: _gone, ...rest } = tour;
    const result = schema.validate({ ...record, tours: [rest] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.flatMap((i) => i.fields)).toContain("/tours/0/cancellationPolicy");
    }
  });

  it("lists leaf fields in ask order, with operator before tours", () => {
    const paths = schema.fields({ arrays: {} }).map((f) => f.path);
    expect(paths[0]).toBe("/operator/businessName");
    expect(paths.indexOf("/operator/paymentMethods")).toBeLessThan(paths.indexOf("/tours/0/name"));
    expect(paths).toContain("/tours/0/meetingPoint/directions");
    expect(paths).toContain("/tours/0/maxGroup");
  });

  it("expands to more tours when the session has more items", () => {
    const paths = schema.fields({ arrays: { "/tours": 2 } }).map((f) => f.path);
    expect(paths).toContain("/tours/1/cancellationPolicy");
  });

  it("marks policies required and children's rules optional", () => {
    const byPath = new Map(schema.fields({ arrays: {} }).map((f) => [f.path, f]));
    expect(byPath.get("/tours/0/cancellationPolicy")?.required).toBe(true);
    expect(byPath.get("/tours/0/weatherPolicy")?.required).toBe(true);
    expect(byPath.get("/tours/0/childrenPolicy")?.required).toBe(false);
  });

  it("has an English and a Spanish question and examples on every field that has examples", () => {
    for (const field of schema.fields({ arrays: {} })) {
      const { question, examples } = field.hint;
      expect(question, field.path).toBeDefined();
      expect(typeof pickText(question!, "en"), field.path).toBe("string");
      expect(typeof pickText(question!, "es"), field.path).toBe("string");
      expect(pickText(question!, "en"), field.path).not.toBe(pickText(question!, "es"));
      if (examples && typeof examples === "object" && !Array.isArray(examples)) {
        expect(Object.keys(examples).sort(), field.path).toEqual(["en", "es"]);
      }
    }
  });

  it("falls back to the same primary language for a regional tag", () => {
    const hint = schema.fields({ arrays: {} }).find((f) => f.path === "/tours/0/meetingPoint/place")!.hint;
    expect(pickText(hint.question!, "es-EC")).toBe("¿Dónde se encuentran con los huéspedes?");
  });
});
