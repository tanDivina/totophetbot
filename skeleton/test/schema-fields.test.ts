import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { loadSchema } from "../src/index.js";
import { canonicalJson } from "../src/canonical-json.js";
import { tourSchema } from "./helpers/tour-schema.js";

describe("LoadedSchema.fields", () => {
  const schema = loadSchema(tourSchema());

  it("lists leaf fields in ask order, expanding array items (R1.3)", () => {
    const paths = schema.fields({ arrays: { "/tours": 2 } }).map((f) => f.path);
    expect(paths).toEqual([
      "/name",
      "/contactEmail",
      "/contactPhone",
      "/tours/0/title",
      "/tours/0/minGroup",
      "/tours/0/maxGroup",
      "/tours/0/price",
      "/tours/1/title",
      "/tours/1/minGroup",
      "/tours/1/maxGroup",
      "/tours/1/price",
    ]);
  });

  it("defaults to one item per array, and zero when the count says so", () => {
    expect(schema.fields({ arrays: {} }).filter((f) => f.path.startsWith("/tours/"))).toHaveLength(4);
    expect(schema.fields({ arrays: { "/tours": 0 } }).filter((f) => f.path.startsWith("/tours/"))).toHaveLength(0);
  });

  it("marks required fields, including through the array", () => {
    const required = Object.fromEntries(schema.fields({ arrays: {} }).map((f) => [f.path, f.required]));
    expect(required).toEqual({
      "/name": true,
      "/contactEmail": false,
      "/contactPhone": false,
      "/tours/0/title": true,
      "/tours/0/minGroup": true,
      "/tours/0/maxGroup": true,
      "/tours/0/price": false,
    });
  });

  it("is not required below an optional array or object", () => {
    const loaded = loadSchema({
      type: "object",
      properties: {
        extras: { type: "array", items: { type: "object", required: ["what"], properties: { what: { type: "string" } } } },
        pickup: { type: "object", required: ["place"], properties: { place: { type: "string" } } },
      },
    });
    expect(loaded.fields({ arrays: {} }).map((f) => [f.path, f.required])).toEqual([
      ["/extras/0/what", false],
      ["/pickup/place", false],
    ]);
  });

  it("carries the title, name and raw x-interview hint", () => {
    const [first, second] = schema.fields({ arrays: {} });
    expect(first).toEqual({
      path: "/name",
      name: "name",
      title: "Business name",
      required: true,
      hint: {
        question: { en: "What is your business called?", es: "¿Cómo se llama tu negocio?" },
        examples: { en: ["Casa del Sol Tours"], es: ["Tours Casa del Sol"] },
        order: 1,
      },
    });
    expect(second?.hint).toEqual({ sensitive: true });
    expect(second).not.toHaveProperty("title");
  });

  it("sorts siblings by x-interview.order, then schema order; unordered fields come last", () => {
    const loaded = loadSchema({
      type: "object",
      properties: {
        a: { type: "string" },
        b: { type: "string", "x-interview": { order: 2 } },
        c: { type: "string", "x-interview": { order: 1 } },
        d: { type: "string", "x-interview": { order: 2 } },
        e: { type: "string" },
      },
    });
    expect(loaded.fields({ arrays: {} }).map((f) => f.name)).toEqual(["c", "b", "d", "a", "e"]);
  });

  it("keeps array items together even when order values differ elsewhere", () => {
    const loaded = loadSchema({
      type: "object",
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: { x: { type: "string", "x-interview": { order: 2 } }, y: { type: "string", "x-interview": { order: 1 } } },
          },
        },
        z: { type: "string", "x-interview": { order: 1 } },
      },
    });
    expect(loaded.fields({ arrays: { "/items": 2 } }).map((f) => f.path)).toEqual([
      "/z",
      "/items/0/y",
      "/items/0/x",
      "/items/1/y",
      "/items/1/x",
    ]);
  });

  it("treats an array of plain values as one field", () => {
    const loaded = loadSchema({
      type: "object",
      properties: { languages: { type: "array", items: { type: "string" } } },
    });
    expect(loaded.fields({ arrays: { "/languages": 3 } }).map((f) => f.path)).toEqual(["/languages"]);
  });

  it("reads the hint from a field that uses $ref", () => {
    const loaded = loadSchema({
      type: "object",
      properties: { a: { $ref: "#/$defs/s", title: "A", "x-interview": { question: "Which a?" } } },
      $defs: { s: { type: "string" } },
    });
    expect(loaded.fields({ arrays: {} })[0]).toMatchObject({ title: "A", hint: { question: "Which a?" } });
  });

  it("escapes property names that contain / or ~", () => {
    const loaded = loadSchema({ type: "object", properties: { "a/b": { type: "string" }, "c~d": { type: "string" } } });
    expect(loaded.fields({ arrays: {} }).map((f) => f.path)).toEqual(["/a~1b", "/c~0d"]);
    expect(loaded.hasField("/a~1b")).toBe(true);
    expect(loaded.validateField("/a~1b", 5).ok).toBe(false);
  });

  it("returns every path as a known field (property over array counts)", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 6 }), (count) => {
        const fields = schema.fields({ arrays: { "/tours": count } });
        for (const field of fields) expect(schema.hasField(field.path)).toBe(true);
        expect(fields.length).toBe(3 + 4 * count);
      }),
    );
  });
});

describe("canonicalJson", () => {
  it("ignores key order, at every depth (property)", () => {
    const shuffle = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(shuffle);
      if (typeof value === "object" && value !== null) {
        return Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, shuffle(v)]));
      }
      return value;
    };
    fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        expect(canonicalJson(shuffle(value))).toBe(canonicalJson(value));
      }),
    );
  });
});
