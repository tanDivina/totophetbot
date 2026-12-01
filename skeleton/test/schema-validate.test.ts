import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { loadSchema, type ValidationIssue, type ValidationResult } from "../src/index.js";
import { tourSchema, validTourRecord } from "./helpers/tour-schema.js";

function issuesOf(result: ValidationResult): ValidationIssue[] {
  if (result.ok) throw new Error("expected validation to fail");
  return result.issues;
}

describe("LoadedSchema.validate (R3.4 issue mapping)", () => {
  const schema = loadSchema(tourSchema());

  it("accepts a valid record", () => {
    expect(schema.validate(validTourRecord())).toEqual({ ok: true });
  });

  it("maps a cross-field rule ($data) to the field that carries it", () => {
    const record = validTourRecord();
    record.tours[0] = { title: "Hike", minGroup: 5, maxGroup: 2, price: 10 };
    expect(issuesOf(schema.validate(record))).toEqual([
      { keyword: "minimum", fields: ["/tours/0/maxGroup"], at: "/tours/0/maxGroup" },
    ]);
  });

  it("maps required to the missing properties", () => {
    const issues = issuesOf(schema.validate({ name: "A", tours: [{ title: "T" }] }));
    // With allErrors Ajv reports one error per missing property.
    expect(issues.every((i) => i.keyword === "required" && i.at === "/tours/0")).toBe(true);
    expect(issues.flatMap((i) => i.fields).sort()).toEqual(["/tours/0/maxGroup", "/tours/0/minGroup"]);
  });

  it("maps missing top-level fields", () => {
    const fields = issuesOf(schema.validate({})).flatMap((i) => i.fields).sort();
    expect(fields).toEqual(["/name", "/tours"]);
  });

  it("maps dependentRequired to both fields", () => {
    const record = { ...validTourRecord(), contactPhone: "123" };
    const issues = issuesOf(schema.validate(record));
    expect(issues).toEqual([
      { keyword: "dependentRequired", fields: ["/contactPhone", "/contactEmail"], at: "" },
    ]);
  });

  it("maps a leaf rule to the leaf, and a rule on an array to no fields", () => {
    expect(issuesOf(schema.validate({ name: 5, tours: [] }))).toEqual(
      expect.arrayContaining([
        { keyword: "type", fields: ["/name"], at: "/name" },
        { keyword: "minItems", fields: [], at: "/tours" },
      ]),
    );
  });

  it("collects every failing rule in one pass", () => {
    const record = { name: "", tours: [{ title: "", minGroup: 0, maxGroup: 0 }] };
    const fields = issuesOf(schema.validate(record)).flatMap((i) => i.fields);
    expect(fields).toEqual(expect.arrayContaining(["/name", "/tours/0/title", "/tours/0/minGroup"]));
  });

  it("maps additionalProperties to the extra property", () => {
    const strict = loadSchema({
      type: "object",
      properties: { a: { type: "string" } },
      additionalProperties: false,
    });
    expect(issuesOf(strict.validate({ a: "x", "b/c": 1 }))).toEqual([
      { keyword: "additionalProperties", fields: ["/b~1c"], at: "" },
    ]);
  });

  it("gives no fields for anyOf, so the caller can fall back to the object", () => {
    const anyOf = loadSchema({
      type: "object",
      properties: { a: { type: "string" }, b: { type: "string" } },
      anyOf: [{ required: ["a"] }, { required: ["b"] }],
    });
    const issues = issuesOf(anyOf.validate({}));
    expect(issues).toContainEqual({ keyword: "anyOf", fields: [], at: "" });
  });

  it("attributes a failing if/then to the fields of the then branch", () => {
    const conditional = loadSchema({
      type: "object",
      properties: { kind: { type: "string" }, licence: { type: "string" } },
      if: { properties: { kind: { const: "guide" } }, required: ["kind"] },
      then: { required: ["licence"] },
    });
    expect(issuesOf(conditional.validate({ kind: "guide" }))).toEqual([
      { keyword: "required", fields: ["/licence"], at: "" },
    ]);
    expect(conditional.validate({ kind: "cook" })).toEqual({ ok: true });
  });

  it("never puts messages or values in issues", () => {
    const secret = "SECRET-VALUE-".repeat(5);
    const result = schema.validate({ name: secret, tours: [{ title: "T", minGroup: 1, maxGroup: 2 }] });
    const issues = issuesOf(result);
    expect(JSON.stringify(issues)).not.toContain("SECRET");
    for (const issue of issues) expect(Object.keys(issue).sort()).toEqual(["at", "fields", "keyword"]);
  });

  it("does not change the record it validates", () => {
    const record = validTourRecord();
    const copy = structuredClone(record);
    schema.validate(record);
    expect(record).toEqual(copy);
  });

  it("agrees with the maxGroup >= minGroup rule for any pair (property)", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 50 }), fc.integer({ min: 1, max: 50 }), (min, max) => {
        const record = { name: "A", tours: [{ title: "T", minGroup: min, maxGroup: max }] };
        expect(schema.validate(record).ok).toBe(max >= min);
      }),
    );
  });
});

describe("LoadedSchema.validateField", () => {
  const schema = loadSchema(tourSchema());

  it("accepts and rejects single values", () => {
    expect(schema.validateField("/name", "Casa")).toEqual({ ok: true });
    expect(issuesOf(schema.validateField("/name", ""))).toEqual([
      { keyword: "minLength", fields: ["/name"], at: "/name" },
    ]);
    expect(issuesOf(schema.validateField("/name", 5))).toEqual([{ keyword: "type", fields: ["/name"], at: "/name" }]);
  });

  it("keeps the real array index in issue paths", () => {
    expect(issuesOf(schema.validateField("/tours/3/minGroup", 0))).toEqual([
      { keyword: "minimum", fields: ["/tours/3/minGroup"], at: "/tours/3/minGroup" },
    ]);
  });

  it("does not apply a $data rule it has no sibling for", () => {
    // maxGroup only has the rule "at least minGroup", which needs the sibling. The session
    // re-checks it on the whole record (checkRecord), so the field check lets these through.
    expect(schema.validateField("/tours/0/maxGroup", 2)).toEqual({ ok: true });
    expect(schema.validateField("/tours/0/maxGroup", 0)).toEqual({ ok: true });
    expect(issuesOf(schema.validateField("/tours/0/maxGroup", "x"))[0]?.keyword).toBe("type");
  });

  it("checks an object value against its subschema and names the missing children", () => {
    const issues = issuesOf(schema.validateField("/tours/1", { title: "x" }));
    expect(issues.flatMap((i) => i.fields).sort()).toEqual(["/tours/1/maxGroup", "/tours/1/minGroup"]);
    expect(issues.every((i) => i.at === "/tours/1")).toBe(true);
  });

  it("checks a whole array value", () => {
    expect(issuesOf(schema.validateField("/tours", []))).toEqual([{ keyword: "minItems", fields: [], at: "/tours" }]);
  });

  it("reports an unknown path", () => {
    expect(issuesOf(schema.validateField("/nope", "x"))).toEqual([
      { keyword: "unknown-path", fields: ["/nope"], at: "/nope" },
    ]);
    expect(issuesOf(schema.validateField("/tours/x/title", "x"))[0]?.keyword).toBe("unknown-path");
  });

  it("validates the whole record for the empty path", () => {
    expect(schema.validateField("", validTourRecord())).toEqual({ ok: true });
  });

  it("passes a value for a field only when the whole record would accept it (property)", () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.integer(), fc.constant(null)), (value) => {
        const field = schema.validateField("/name", value).ok;
        const whole = schema.validate({ ...validTourRecord(), name: value }).ok;
        expect(field).toBe(whole);
      }),
    );
  });
});

describe("LoadedSchema.hasField", () => {
  const schema = loadSchema(tourSchema());

  it("knows fields, containers and any array index", () => {
    for (const path of ["", "/name", "/tours", "/tours/0", "/tours/12/price"]) {
      expect(schema.hasField(path), path).toBe(true);
    }
  });

  it("rejects unknown or malformed paths", () => {
    for (const path of ["name", "/nope", "/tours/price", "/tours/-1", "/tours/01", "/name/0"]) {
      expect(schema.hasField(path), path).toBe(false);
    }
  });
});
