import { describe, expect, it } from "vitest";
import { loadSchema } from "../src/schema/index.js";
import {
  addItem,
  answer,
  approve,
  buildRecord,
  change,
  checkRecord,
  createSession,
  propose,
  skip,
  type Session,
  type Source,
} from "../src/session/index.js";
import { tourSchema } from "./helpers/tour-schema.js";

const schema = loadSchema(tourSchema());
const src = (quote: string): Source => ({ kind: "reply", turn: 0, quote });
const fresh = (): Session => createSession(schema, { language: "en" });

function withRequired(minGroup: number, maxGroup: number): Session {
  let s = fresh();
  s = answer(s, "/name", "Casa del Sol", src("Casa del Sol"));
  s = answer(s, "/tours/0/title", "Sunrise hike", src("Sunrise hike"));
  s = answer(s, "/tours/0/minGroup", minGroup, src(String(minGroup)));
  s = answer(s, "/tours/0/maxGroup", maxGroup, src(String(maxGroup)));
  return s;
}

describe("buildRecord", () => {
  it("contains confirmed fields only", () => {
    let s = withRequired(2, 8);
    s = propose(s, "/contactEmail", "a@b.co", src("a@b.co"), "inferred");
    s = skip(s, "/contactPhone");
    expect(buildRecord(s)).toEqual({
      name: "Casa del Sol",
      tours: [{ title: "Sunrise hike", minGroup: 2, maxGroup: 8 }],
    });
  });

  it("is empty for a fresh session", () => {
    expect(buildRecord(fresh())).toEqual({});
  });

  it("fills a gap before a later array item with an empty object", () => {
    let s = addItem(fresh(), schema, "/tours");
    s = answer(s, "/tours/1/title", "Night walk", src("Night walk"));
    expect(buildRecord(s)).toEqual({ tours: [{}, { title: "Night walk" }] });
  });

  it("does not share values with the session", () => {
    const s = answer(fresh(), "/name", { nested: ["a"] }, src("x"));
    const record = buildRecord(s) as { name: { nested: string[] } };
    record.name.nested.push("b");
    expect(s.fields["/name"]).toMatchObject({ value: { nested: ["a"] } });
  });
});

describe("checkRecord: approval step (R3.3)", () => {
  it("moves to approval when every required field is confirmed or skipped", () => {
    const s = checkRecord(withRequired(2, 8), schema);
    expect(s.step).toBe("approval");
    expect(s.invalid).toEqual({});
  });

  it("does not wait for optional empty fields", () => {
    const s = checkRecord(withRequired(2, 8), schema);
    expect(s.fields["/contactEmail"]).toEqual({ status: "empty" });
    expect(s.step).toBe("approval");
  });

  it("stays interviewing while a required field is empty", () => {
    const s = checkRecord(fresh(), schema);
    expect(s.step).toBe("interviewing");
  });

  it("stays interviewing while any field is proposed or in conflict", () => {
    const proposed = propose(withRequired(2, 8), "/contactEmail", "a@b.co", src("a@b.co"), "inferred");
    expect(checkRecord(proposed, schema).step).toBe("interviewing");
    const conflict = answer(withRequired(2, 8), "/name", "Other", src("Other"));
    expect(conflict.fields["/name"]?.status).toBe("conflict");
    expect(checkRecord(conflict, schema).step).toBe("interviewing");
  });

  it("accepts a skipped required field without flagging it (R2.2)", () => {
    let s = withRequired(2, 8);
    s = skip(s, "/tours/0/maxGroup");
    const checked = checkRecord(s, schema);
    expect(checked.invalid).toEqual({});
    expect(checked.step).toBe("approval");
  });

  it("accepts a session where everything required is skipped", () => {
    let s = fresh();
    for (const path of ["/name", "/tours/0/title", "/tours/0/minGroup", "/tours/0/maxGroup"]) s = skip(s, path);
    const checked = checkRecord(s, schema);
    expect(checked.invalid).toEqual({});
    expect(checked.step).toBe("approval");
  });

  it("does not flag empty or skipped leaves under an absent required array", () => {
    // The record is {} so Ajv reports "tours" as missing. The optional, empty /tours/0/price
    // and the skipped leaves must not be flagged for it.
    let s = fresh();
    for (const path of ["/name", "/tours/0/title", "/tours/0/minGroup", "/tours/0/maxGroup"]) s = skip(s, path);
    expect(s.fields["/tours/0/price"]).toEqual({ status: "empty" });
    const checked = checkRecord(s, schema);
    expect(checked.invalid["/tours/0/price"]).toBeUndefined();
    expect(Object.keys(checked.invalid)).toEqual([]);
  });

  it("still flags a confirmed leaf when its array fails a rule", () => {
    let s = fresh();
    s = answer(s, "/name", "Casa del Sol", src("Casa del Sol"));
    s = answer(s, "/tours/0/price", -5, src("-5"));
    s = skip(s, "/tours/0/title");
    s = skip(s, "/tours/0/minGroup");
    s = skip(s, "/tours/0/maxGroup");
    const checked = checkRecord(s, schema);
    expect(checked.invalid).toEqual({ "/tours/0/price": "rule" });
  });

  it("keeps an approval when nothing changed", () => {
    const approved = approve(checkRecord(withRequired(2, 8), schema), "h", "2026-12-01T00:00:00.000Z");
    const again = checkRecord(approved, schema);
    expect(again).toEqual(approved);
    expect(again.step).toBe("approved");
  });

  it("is idempotent", () => {
    const once = checkRecord(withRequired(5, 3), schema);
    expect(checkRecord(once, schema)).toEqual(once);
  });
});

describe("checkRecord: whole-record rules (R3.4)", () => {
  it("flags maxGroup when it is below minGroup, and a corrected answer reaches approval", () => {
    const checked = checkRecord(withRequired(5, 3), schema);
    expect(checked.step).toBe("interviewing");
    expect(checked.invalid).toEqual({ "/tours/0/maxGroup": "rule" });
    // status and value are kept, so the question can show the earlier value
    expect(checked.fields["/tours/0/maxGroup"]).toMatchObject({ status: "confirmed", value: 3 });

    const corrected = answer(checked, "/tours/0/maxGroup", 10, src("10"));
    expect(corrected.fields["/tours/0/maxGroup"]).toMatchObject({ status: "confirmed", value: 10 });
    expect(corrected.invalid).toEqual({});
    expect(checkRecord(corrected, schema).step).toBe("approval");
  });

  it("keeps a rule flag on another field until the next check, then drops it", () => {
    const checked = checkRecord(withRequired(5, 3), schema);
    const lowered = change(checked, "/tours/0/minGroup", 1, src("1"));
    expect(lowered.invalid).toEqual({ "/tours/0/maxGroup": "rule" });
    expect(lowered.step).toBe("interviewing");
    const rechecked = checkRecord(lowered, schema);
    expect(rechecked.invalid).toEqual({});
    expect(rechecked.step).toBe("approval");
  });

  it("flags every field a dependentRequired rule names", () => {
    const s = answer(withRequired(2, 8), "/contactPhone", "555 0100", src("555 0100"));
    const checked = checkRecord(s, schema);
    expect(checked.invalid).toEqual({ "/contactPhone": "rule", "/contactEmail": "rule" });
    expect(checked.step).toBe("interviewing");
  });

  it("does not flag a skipped field a rule names", () => {
    let s = answer(withRequired(2, 8), "/contactPhone", "555 0100", src("555 0100"));
    s = skip(s, "/contactEmail");
    const checked = checkRecord(s, schema);
    expect(checked.invalid).toEqual({ "/contactPhone": "rule" });
  });

  it("falls back to the confirmed children of the object when a rule names no field", () => {
    const anyOfSchema = loadSchema({
      type: "object",
      required: ["a", "b"],
      properties: { a: { type: "string" }, b: { type: "string" }, c: { type: "string" } },
      anyOf: [
        { properties: { a: { const: "x" } }, required: ["a"] },
        { properties: { b: { const: "y" } }, required: ["b"] },
      ],
    });
    let s = createSession(anyOfSchema, { language: "en" });
    for (const path of ["/a", "/b", "/c"]) s = answer(s, path, "no", src("no"));
    const checked = checkRecord(s, anyOfSchema);
    expect(checked.step).toBe("interviewing");
    // "/c" is flagged only by the fallback; no error names it
    expect(checked.invalid).toEqual({ "/a": "rule", "/b": "rule", "/c": "rule" });
  });

  it("keeps a value flag across a check", () => {
    const s0 = withRequired(2, 8);
    const flagged = { ...s0, invalid: { "/name": "value" as const } };
    const checked = checkRecord(flagged, schema);
    expect(checked.invalid).toEqual({ "/name": "value" });
    expect(checked.step).toBe("interviewing");
  });

  it("makes the invalid-flag round trip: a rule flag then a fix reaches approval with the fixed record", () => {
    let s = checkRecord(withRequired(4, 2), schema);
    s = answer(s, "/tours/0/maxGroup", 6, src("6"));
    s = checkRecord(s, schema);
    expect(s.step).toBe("approval");
    expect(buildRecord(s)).toEqual({
      name: "Casa del Sol",
      tours: [{ title: "Sunrise hike", minGroup: 4, maxGroup: 6 }],
    });
  });
});
