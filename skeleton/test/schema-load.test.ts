import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { SchemaError, loadSchema } from "../src/index.js";
import { tourSchema } from "./helpers/tour-schema.js";

function withName(xInterview: unknown) {
  return {
    type: "object",
    properties: { name: { type: "string", "x-interview": xInterview } },
  };
}

function loadError(raw: unknown): SchemaError {
  try {
    loadSchema(raw);
  } catch (e) {
    expect(e).toBeInstanceOf(SchemaError);
    return e as SchemaError;
  }
  throw new Error("expected loadSchema to throw");
}

describe("loadSchema: accepting schemas (R1.1, R1.3)", () => {
  it("loads a schema with nested objects, arrays of objects, $ref and x-interview", () => {
    const loaded = loadSchema(tourSchema());
    expect(loaded.id).toBe("https://example.test/tour.schema.json");
  });

  it("uses a content hash as id when the schema has no $id", () => {
    const a = loadSchema({ type: "object", properties: { a: { type: "string" } } });
    const b = loadSchema({ properties: { a: { type: "string" } }, type: "object" });
    const c = loadSchema({ type: "object", properties: { b: { type: "string" } } });
    expect(a.id).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(b.id).toBe(a.id);
    expect(c.id).not.toBe(a.id);
  });

  it("accepts every allowed x-interview key", () => {
    expect(() =>
      loadSchema(
        withName({
          question: "What is your name?",
          examples: ["Ana"],
          language: "es-MX",
          sensitive: true,
          order: 2,
        }),
      ),
    ).not.toThrow();
  });

  it("accepts a nested object", () => {
    expect(() =>
      loadSchema({
        type: "object",
        properties: {
          meeting: { type: "object", properties: { place: { type: "string", "x-interview": { order: 1 } } } },
        },
      }),
    ).not.toThrow();
  });
});

describe("loadSchema: rejecting schemas (R1.2)", () => {
  it.each([null, "text", 5, [], true])("rejects a schema that is not an object: %j", (raw) => {
    expect(loadError(raw).fieldPath).toBe("");
  });

  it("rejects a root that has no properties", () => {
    expect(loadError({ type: "object" }).fieldPath).toBe("");
  });

  it("rejects an invalid JSON Schema and names the field", () => {
    const error = loadError({ type: "object", properties: { a: { type: "nope" } } });
    expect(error.fieldPath).toBe("/a");
    expect(error.message).toContain("/a");
  });

  it("rejects a schema from another draft", () => {
    const error = loadError({
      $schema: "http://json-schema.org/draft-07/schema#",
      type: "object",
      properties: { a: { type: "string" } },
    });
    expect(error).toBeInstanceOf(SchemaError);
  });

  it("rejects a recursive $ref", () => {
    const error = loadError({
      type: "object",
      properties: { child: { $ref: "#/$defs/node" } },
      $defs: { node: { type: "object", properties: { child: { $ref: "#/$defs/node" } } } },
    });
    expect(error.fieldPath).toBe("/child/child");
  });

  it("rejects a $ref that cannot be resolved", () => {
    const error = loadError({ type: "object", properties: { a: { $ref: "#/$defs/missing" } } });
    expect(error.fieldPath).toBe("/a");
  });

  it("rejects an unknown x-interview key and names the field", () => {
    const error = loadError(withName({ question: "x", hint: "y" }));
    expect(error.fieldPath).toBe("/name");
    expect(error.message).toContain("/name");
    expect(error.message).toContain("hint");
  });

  it("names array item fields with a star segment", () => {
    const schema = tourSchema() as { $defs: { tour: { properties: { title: Record<string, unknown> } } } };
    schema.$defs.tour.properties.title["x-interview"] = { colour: "red" };
    const error = loadError(schema);
    expect(error.fieldPath).toBe("/tours/*/title");
    expect(error.message).toContain("/tours/*/title");
  });

  it("rejects an unknown x-interview key on a field that uses $ref", () => {
    const error = loadError({
      type: "object",
      properties: { a: { $ref: "#/$defs/s", "x-interview": { nope: 1 } } },
      $defs: { s: { type: "string" } },
    });
    expect(error.fieldPath).toBe("/a");
  });

  it("rejects a misspelled keyword elsewhere in the schema", () => {
    const error = loadError({ type: "object", properties: { a: { type: "string", "x-intervew": {} } } });
    expect(error).toBeInstanceOf(SchemaError);
  });

  it.each([
    ["x-interview is an array", []],
    ["x-interview is null", null],
    ["x-interview is a string", "ask nicely"],
    ["empty question", { question: "" }],
    ["question is a number", { question: 5 }],
    ["empty question map", { question: {} }],
    ["question map key is not a tag", { question: { "not a tag!": "x" } }],
    ["question map value is not a string", { question: { en: 5 } }],
    ["question map value is empty", { question: { en: "" } }],
    ["question is a string array", { question: ["a"] }],
    ["examples is a plain string", { examples: "a" }],
    ["examples has an empty string", { examples: [""] }],
    ["examples has a number", { examples: [1] }],
    ["empty examples map", { examples: {} }],
    ["examples map value is a string", { examples: { en: "a" } }],
    ["examples map key is not a tag", { examples: { en_US: ["a"] } }],
    ["language is not a tag", { language: "en_US" }],
    ["language is a number", { language: 3 }],
    ["sensitive is a string", { sensitive: "yes" }],
    ["order is a string", { order: "1" }],
    ["order is null", { order: null }],
  ])("rejects a bad x-interview: %s", (_label, hint) => {
    expect(loadError(withName(hint)).fieldPath).toBe("/name");
  });
});

describe("loadSchema: localized hints (R1.4)", () => {
  it("accepts question and examples as one value or as a language map", () => {
    const hints = [
      { question: "One question", examples: ["a", "b"] },
      { question: { en: "One", "es-MX": "Uno" }, examples: { en: ["a"], es: ["b", "c"] } },
      { question: "Plain", examples: { nl: ["x"] } },
    ];
    for (const hint of hints) expect(() => loadSchema(withName(hint))).not.toThrow();
  });

  it("rejects any unknown key under x-interview (property)", () => {
    const allowed = new Set(["question", "examples", "language", "sensitive", "order"]);
    fc.assert(
      fc.property(
        fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_-]{0,11}$/).filter((key) => !allowed.has(key)),
        (key) => {
          const error = loadError(withName({ [key]: 1 }));
          expect(error.fieldPath).toBe("/name");
        },
      ),
    );
  });

  it("accepts any combination of valid hint values (property)", () => {
    const text = fc.stringMatching(/^[A-Za-z][A-Za-z ?]{0,20}$/);
    const tag = fc.constantFrom("en", "es", "nl", "en-US", "es-MX", "pt-BR");
    const localized = <T>(value: fc.Arbitrary<T>) =>
      fc.oneof(value, fc.dictionary(tag, value, { minKeys: 1, maxKeys: 4 }));
    fc.assert(
      fc.property(
        fc.record(
          {
            question: localized(text),
            examples: localized(fc.array(text, { maxLength: 3 })),
            language: tag,
            sensitive: fc.boolean(),
            order: fc.integer({ min: -5, max: 50 }),
          },
          { requiredKeys: [] },
        ),
        (hint) => {
          expect(() => loadSchema(withName(hint))).not.toThrow();
        },
      ),
    );
  });
});
