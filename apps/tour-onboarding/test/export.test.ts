import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { approveSession, change, checkRecord, buildRecord } from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import {
  ALLOWED_JSON_LD_KEYS,
  ExportError,
  exportJson,
  exportJsonLd,
  exportMarkdown,
  exportMarkdownListings,
  exportWhatsApp,
} from "../src/export/index.js";
import { LABELS, LANGS, WEEKDAYS } from "../src/labels.js";
import {
  OPERATOR_VALUES,
  SOURCE,
  approvedSession,
  fullSession,
  fullTourValues,
  schema,
} from "./helpers/approved.js";

const EXPECTED_MARKDOWN_EN = `# Sunrise walk to the waterfall

A guided walk through cloud forest to a 40 metre waterfall, with breakfast on the rocks.

- Duration: 3 hours
- Days: Monday, Wednesday, Saturday
- Start times: 06:30
- Meeting point: In front of the church in the main square. [Map](https://maps.app.goo.gl/example)
- Pickup: Free pickup from hotels in the town centre
- Price: 35 USD per person
- Children: Under 5 free, ages 5 to 12 pay half, minimum age 5
- Group size: 2 to 8 people

## Included

- Guide
- Entrance fee
- Breakfast

## Not included

- Lunch
- Tips

## What to bring

- Water
- Sun hat

## Good to know

Easy walk, not wheelchair accessible

Weather: If it rains hard we move the tour to the next day.

Cancellation: Free cancellation up to 24 hours before the start.

Book with Sendero Verde Tours: WhatsApp +593 99 000 0000

Languages: Spanish, English

Payment: Cash, Bank transfer
`;

const EXPECTED_WHATSAPP_EN = `Sunrise walk to the waterfall
A guided walk through cloud forest to a 40 metre waterfall, with breakfast on the rocks.

Duration: 3 hours
Days: Monday, Wednesday, Saturday
Start: 06:30
Meet at: In front of the church in the main square. https://maps.app.goo.gl/example
Pickup: Free pickup from hotels in the town centre
Price: 35 USD per person
Children: Under 5 free, ages 5 to 12 pay half, minimum age 5
Group size: 2 to 8 people
Includes: Guide, Entrance fee, Breakfast
Not included: Lunch, Tips
Bring: Water, Sun hat
Good to know: Easy walk, not wheelchair accessible

Weather: If it rains hard we move the tour to the next day.
Cancellation: Free cancellation up to 24 hours before the start.

Book with Sendero Verde Tours: WhatsApp +593 99 000 0000
Languages: Spanish, English
Payment: Cash, Bank transfer
`;

const withTours = (language: string, tours: number, extra: Record<string, unknown> = {}) =>
  approvedSession({
    language,
    tours,
    values: {
      ...OPERATOR_VALUES,
      ...Object.assign({}, ...Array.from({ length: tours }, (_, i) => fullTourValues(i, `Tour number ${i + 1}`))),
      ...extra,
    },
  });

describe("exportJson", () => {
  it("is the approved record and nothing else", () => {
    const session = fullSession();
    const json = exportJson(session, schema);
    expect(JSON.parse(json)).toEqual(buildRecord(session));
    expect(json.endsWith("\n")).toBe(true);
  });

  it("leaves a skipped field out", () => {
    const { ["/tours/0/cancellationPolicy"]: _gone, ...rest } = fullTourValues(0);
    const skipped = approvedSession({
      values: { ...OPERATOR_VALUES, ...rest },
      skipped: ["/tours/0/cancellationPolicy"],
    });
    const out = JSON.parse(exportJson(skipped, schema)) as { tours: Record<string, unknown>[] };
    expect(out.tours[0]).not.toHaveProperty("cancellationPolicy");
  });
});

describe("exportMarkdown", () => {
  it("writes the full English listing", () => {
    expect(exportMarkdown(fullSession(), schema)).toBe(EXPECTED_MARKDOWN_EN);
  });

  it("uses the session language by default and an explicit language when given", () => {
    const session = fullSession("es-EC");
    const md = exportMarkdown(session, schema);
    expect(md).toContain("- Duración: 3 horas");
    expect(md).toContain("- Días: lunes, miércoles, sábado");
    expect(md).toContain("- Precio: 35 USD por persona");
    expect(md).toContain("- Tamaño del grupo: 2 a 8 personas");
    expect(md).toContain("Reserve con Sendero Verde Tours: WhatsApp +593 99 000 0000");
    expect(exportMarkdown(session, schema, "en")).toBe(EXPECTED_MARKDOWN_EN);
  });

  it("keeps free text exactly as the person said it, whatever the language", () => {
    const md = exportMarkdown(fullSession("es"), schema);
    expect(md).toContain("Free cancellation up to 24 hours before the start.");
  });

  it("writes one listing per tour, in order, with a rule between them", () => {
    const md = exportMarkdown(withTours("en", 2), schema);
    const parts = md.split("\n\n---\n\n");
    expect(parts).toHaveLength(2);
    expect(parts[0]).toContain("# Tour number 1");
    expect(parts[1]).toContain("# Tour number 2");
    expect(exportMarkdownListings(withTours("en", 2), schema).map((l) => l.index)).toEqual([0, 1]);
  });

  it("formats durations", () => {
    for (const [minutes, en, es] of [
      [45, "45 minutes", "45 minutos"],
      [60, "1 hour", "1 hora"],
      [90, "1 hour and 30 minutes", "1 hora y 30 minutos"],
      [135, "2 hours and 15 minutes", "2 horas y 15 minutos"],
    ] as const) {
      expect(LABELS.en.formatDuration(minutes)).toBe(en);
      expect(LABELS.es.formatDuration(minutes)).toBe(es);
    }
  });

  it("formats a decimal price by language", () => {
    const values = { ...OPERATOR_VALUES, ...fullTourValues(0), "/tours/0/pricePerPerson": 12.5 };
    expect(exportMarkdown(approvedSession({ language: "en", values }), schema)).toContain("- Price: 12.5 USD per person");
    expect(exportMarkdown(approvedSession({ language: "es", values }), schema)).toContain("- Precio: 12,5 USD por persona");
  });

  it("writes a plain text meeting direction as a sentence, not a link", () => {
    const values = {
      ...OPERATOR_VALUES,
      ...fullTourValues(0),
      "/tours/0/meetingPoint/directions": "Two blocks up from the bus station, blue door",
    };
    const md = exportMarkdown(approvedSession({ values }), schema);
    expect(md).toContain(
      "- Meeting point: In front of the church in the main square. Two blocks up from the bus station, blue door",
    );
    expect(md).not.toContain("[Map]");
  });

  it("keeps a multi-line value on one line inside a list item", () => {
    const values = { ...OPERATOR_VALUES, ...fullTourValues(0), "/tours/0/childrenPolicy": "Under 5 free,\nages 5 to 12 pay half" };
    const md = exportMarkdown(approvedSession({ values }), schema);
    expect(md).toContain("- Children: Under 5 free, ages 5 to 12 pay half\n");
  });

  it("prints no line, heading or placeholder for a skipped field", () => {
    const { ["/tours/0/weatherPolicy"]: _w, ["/tours/0/cancellationPolicy"]: _c, ["/tours/0/fitnessNotes"]: _f, ...rest } =
      fullTourValues(0);
    const md = exportMarkdown(
      approvedSession({
        values: { ...OPERATOR_VALUES, ...rest },
        skipped: ["/tours/0/weatherPolicy", "/tours/0/cancellationPolicy"],
      }),
      schema,
    );
    expect(md).not.toContain("Good to know");
    expect(md).not.toContain("Weather");
    expect(md).not.toContain("Cancellation");
    expect(md).not.toMatch(/not provided|n\/a|unknown|none/i);
  });

  it("titles a tour whose name was skipped with a numbered fallback", () => {
    const { ["/tours/0/name"]: _n, ...rest } = fullTourValues(0);
    const md = exportMarkdown(
      approvedSession({ values: { ...OPERATOR_VALUES, ...rest }, skipped: ["/tours/0/name"] }),
      schema,
    );
    expect(md.startsWith("# Tour 1\n")).toBe(true);
  });

  it("still writes the operator's confirmed facts when every tour field was skipped", () => {
    const skipped = schema
      .fields({ arrays: {} })
      .filter((f) => f.path.startsWith("/tours/") && f.required)
      .map((f) => f.path);
    const session = approvedSession({ values: { ...OPERATOR_VALUES }, skipped });
    expect(exportMarkdownListings(session, schema)).toEqual([]);
    const md = exportMarkdown(session, schema);
    expect(md).toContain("Book with Sendero Verde Tours");
    expect(md).toContain("Payment: Cash, Bank transfer");
    expect(exportWhatsApp(session, schema)).toEqual([]);
    expect(exportJsonLd(session, schema)).toEqual([]);
  });
});

describe("exportWhatsApp", () => {
  it("writes the full English text", () => {
    expect(exportWhatsApp(fullSession(), schema)).toEqual([
      { index: 0, tour: "Sunrise walk to the waterfall", text: EXPECTED_WHATSAPP_EN },
    ]);
  });

  it("adds no Markdown characters of its own", () => {
    for (const lang of LANGS) {
      for (const { text } of exportWhatsApp(withTours(lang, 2), schema)) {
        expect(text).not.toMatch(/[*_#[\]`]/);
        expect(text).not.toContain("---");
      }
    }
  });

  it("writes Spanish labels", () => {
    const [first] = exportWhatsApp(fullSession("es"), schema);
    expect(first?.text).toContain("Salida: 06:30");
    expect(first?.text).toContain("Precio: 35 USD por persona");
    expect(first?.text).toContain("Mal tiempo: If it rains hard");
  });

  it("returns one text per tour, matched to the tour index", () => {
    const result = exportWhatsApp(withTours("en", 2), schema);
    expect(result.map((r) => [r.index, r.tour])).toEqual([
      [0, "Tour number 1"],
      [1, "Tour number 2"],
    ]);
  });
});

describe("exportJsonLd", () => {
  it("writes a TouristTrip with the mapped properties", () => {
    expect(exportJsonLd(fullSession(), schema)).toEqual([
      {
        "@context": "https://schema.org",
        "@type": "TouristTrip",
        name: "Sunrise walk to the waterfall",
        description: "A guided walk through cloud forest to a 40 metre waterfall, with breakfast on the rocks.",
        departureTime: "06:30",
        tripOrigin: {
          "@type": "Place",
          name: "In front of the church in the main square",
          hasMap: "https://maps.app.goo.gl/example",
        },
        offers: { "@type": "Offer", price: 35, priceCurrency: "USD" },
        provider: { "@type": "Organization", name: "Sendero Verde Tours", knowsLanguage: ["Spanish", "English"] },
      },
    ]);
  });

  it("writes several start times as an array and plain directions as a description", () => {
    const values = {
      ...OPERATOR_VALUES,
      ...fullTourValues(0),
      "/tours/0/startTimes": ["09:00", "14:00"],
      "/tours/0/meetingPoint/directions": "Blue door, two blocks up",
    };
    const [trip] = exportJsonLd(approvedSession({ values }), schema) as Record<string, any>[];
    expect(trip?.departureTime).toEqual(["09:00", "14:00"]);
    expect(trip?.tripOrigin).toEqual({
      "@type": "Place",
      name: "In front of the church in the main square",
      description: "Blue door, two blocks up",
    });
  });

  it("puts contact in a typed property only when it is a bare email or phone number", () => {
    const provider = (contact: string) => {
      const values = { ...OPERATOR_VALUES, ...fullTourValues(0), "/operator/contact": contact };
      const [trip] = exportJsonLd(approvedSession({ values }), schema) as Record<string, any>[];
      return trip?.provider as Record<string, unknown>;
    };
    expect(provider("reservas@example.com")).toMatchObject({ email: "reservas@example.com" });
    expect(provider("+593 99 000 0000")).toMatchObject({ telephone: "+593 99 000 0000" });
    expect(provider("WhatsApp +593 99 000 0000 or reservas@example.com")).not.toHaveProperty("email");
    expect(provider("WhatsApp +593 99 000 0000 or reservas@example.com")).not.toHaveProperty("telephone");
  });

  it("emits only keys that schema.org defines for each type, and is valid JSON", () => {
    const trips = exportJsonLd(withTours("en", 2), schema);
    const roundTripped = JSON.parse(JSON.stringify(trips)) as Record<string, any>[];
    expect(roundTripped).toEqual(trips);
    for (const trip of roundTripped) {
      expect(trip["@type"]).toBe("TouristTrip");
      expect(Object.keys(trip).filter((k) => !(ALLOWED_JSON_LD_KEYS.TouristTrip as readonly string[]).includes(k))).toEqual([]);
      for (const [key, type] of [
        ["tripOrigin", "Place"],
        ["offers", "Offer"],
        ["provider", "Organization"],
      ] as const) {
        expect(trip[key]["@type"]).toBe(type);
        expect(Object.keys(trip[key]).filter((k) => !(ALLOWED_JSON_LD_KEYS[type] as readonly string[]).includes(k))).toEqual([]);
      }
    }
  });

  it("leaves out fields that have no slot on TouristTrip", () => {
    const [trip] = exportJsonLd(fullSession(), schema);
    const text = JSON.stringify(trip);
    for (const word of ["Free cancellation", "Under 5 free", "wheelchair", "Guide", "monday"]) {
      expect(text).not.toContain(word);
    }
  });

  it("writes an Offer with no currency when only the price was confirmed", () => {
    const { ["/tours/0/currency"]: _c, ...rest } = fullTourValues(0);
    const session = approvedSession({
      values: { ...OPERATOR_VALUES, ...rest },
      skipped: ["/tours/0/currency"],
    });
    const [trip] = exportJsonLd(session, schema) as Record<string, any>[];
    expect(trip?.offers).toEqual({ "@type": "Offer", price: 35 });
  });
});

describe("export guard (R4.3)", () => {
  const exporters: [string, (s: ReturnType<typeof fullSession>) => unknown][] = [
    ["json", (s) => exportJson(s, schema)],
    ["markdown", (s) => exportMarkdown(s, schema)],
    ["whatsapp", (s) => exportWhatsApp(s, schema)],
    ["json-ld", (s) => exportJsonLd(s, schema)],
  ];

  for (const [name, run] of exporters) {
    it(`${name}: refuses a session that was never approved`, () => {
      const approved = fullSession();
      const { approval: _a, ...rest } = approved;
      const open = { ...rest, step: "interviewing" as const };
      expect(() => run(open)).toThrowError(ExportError);
      try {
        run(open);
      } catch (error) {
        expect((error as ExportError).code).toBe("not-approved");
      }
    });

    it(`${name}: refuses once a field changed after approval`, () => {
      const edited = change(fullSession(), "/tours/0/maxGroup", 10, SOURCE);
      expect(edited.step).toBe("interviewing");
      expect(() => run(edited)).toThrowError(ExportError);
    });

    it(`${name}: refuses a stored session edited into an invalid record`, () => {
      const approved = fullSession();
      const tampered = {
        ...approved,
        fields: {
          ...approved.fields,
          "/tours/0/currency": { status: "confirmed" as const, value: "dollars", source: SOURCE },
        },
      };
      expect(tampered.step).toBe("approved");
      expect(() => run(tampered)).toThrowError(ExportError);
    });

    it(`${name}: refuses a session made with another schema`, () => {
      const other = { ...fullSession(), schemaId: "https://example.com/other.json" };
      expect(() => run(other)).toThrowError(ExportError);
    });
  }

  it("exports again after the change is checked and approved again", () => {
    let session = change(fullSession(), "/tours/0/maxGroup", 10, SOURCE);
    session = checkRecord(session, schema);
    expect(session.step).toBe("approval");
    session = approveSession(session, schema, "2026-12-02T00:00:00.000Z");
    expect(exportMarkdown(session, schema)).toContain("- Group size: 2 to 10 people");
  });

  it("refuses a session whose approval hash does not match the stored values", () => {
    const approved = fullSession();
    const forged = { ...approved, approval: { hash: "not-the-real-hash", at: "2026-12-01T00:00:00.000Z" } };
    for (const [, run] of exporters) {
      expect(() => run(forged)).toThrowError(ExportError);
      try {
        run(forged);
      } catch (error) {
        expect((error as ExportError).code).toBe("changed-since-approval");
      }
    }
  });

  it("refuses a value changed behind the approval, whatever the step says", () => {
    const approved = fullSession();
    const edited = {
      ...approved,
      fields: {
        ...approved.fields,
        "/tours/0/maxGroup": { status: "confirmed" as const, value: 10, source: SOURCE },
      },
    };
    expect(edited.step).toBe("approved");
    for (const [, run] of exporters) expect(() => run(edited)).toThrowError(ExportError);
    try {
      exportJson(edited, schema);
    } catch (error) {
      expect((error as ExportError).code).toBe("changed-since-approval");
    }
  });

  it("names the problem, never a value, in the error message", () => {
    const edited = change(fullSession(), "/tours/0/name", "Secret tour name", SOURCE);
    let message = "";
    try {
      exportMarkdown(edited, schema);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toBe("");
    expect(message).not.toContain("Secret tour name");
  });
});

describe("labels", () => {
  it("has the same keys in English and Spanish", () => {
    expect(Object.keys(LABELS.es).sort()).toEqual(Object.keys(LABELS.en).sort());
    expect(Object.keys(LABELS.es.weekdays).sort()).toEqual([...WEEKDAYS].sort());
  });

  it("uses no em dash in any export source file", () => {
    const dir = fileURLToPath(new URL("../src/", import.meta.url));
    const files = readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(readFileSync(join(dir, file), "utf8"), file).not.toContain("\u2014");
    }
  });
});
