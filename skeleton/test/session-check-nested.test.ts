import { describe, expect, it } from "vitest";
import { loadSchema } from "../src/schema/index.js";
import {
  addItem,
  answer,
  buildRecord,
  change,
  checkRecord,
  createSession,
  skip,
  type Session,
  type Source,
} from "../src/session/index.js";
import { tourSchema } from "./helpers/tour-schema.js";

// The shared tour schema plus a required `meetingPoint` object on each tour. Its two fields are
// optional, so a person may skip both. The object is then absent from the record and Ajv reports
// a missing `meetingPoint`, an issue that is about skipped fields only.
function schemaWithMeetingPoint(): Record<string, unknown> {
  const base = tourSchema() as {
    $defs: { tour: { required: string[]; properties: Record<string, unknown> } };
  };
  const tour = base.$defs.tour;
  tour.required = [...tour.required, "meetingPoint"];
  tour.properties["meetingPoint"] = {
    type: "object",
    title: "Meeting point",
    properties: {
      lat: { type: "number", minimum: -90, maximum: 90 },
      lng: { type: "number", minimum: -180, maximum: 180 },
    },
  };
  return base;
}

const schema = loadSchema(schemaWithMeetingPoint());
const src = (quote: string): Source => ({ kind: "reply", turn: 0, quote });

/** Tour 0 fully answered except its two meeting point fields. */
function tourZero(): Session {
  let s = createSession(schema, { language: "en" });
  s = answer(s, "/name", "Casa del Sol", src("Casa del Sol"));
  s = answer(s, "/tours/0/title", "Sunrise hike", src("Sunrise hike"));
  s = answer(s, "/tours/0/minGroup", 2, src("2"));
  s = answer(s, "/tours/0/maxGroup", 8, src("8"));
  s = answer(s, "/tours/0/price", 40, src("40"));
  return s;
}

describe("checkRecord: optional fields of a nested object that were skipped", () => {
  it("registers the nested fields as leaves of the tour", () => {
    const s = tourZero();
    expect(s.fields["/tours/0/meetingPoint/lat"]).toEqual({ status: "empty" });
    expect(s.fields["/tours/0/meetingPoint/lng"]).toEqual({ status: "empty" });
  });

  it("does not flag the tour's confirmed fields when both meeting point fields are skipped", () => {
    let s = tourZero();
    s = skip(s, "/tours/0/meetingPoint/lat");
    s = skip(s, "/tours/0/meetingPoint/lng");
    const tours = buildRecord(s)["tours"] as Record<string, unknown>[];
    expect(tours[0]).not.toHaveProperty("meetingPoint");

    const checked = checkRecord(s, schema);
    expect(checked.invalid).toEqual({});
    expect(checked.step).toBe("approval");
  });

  it("does not flag the tour's confirmed fields when both meeting point fields were never asked", () => {
    const checked = checkRecord(tourZero(), schema);
    expect(checked.invalid).toEqual({});
    expect(checked.step).toBe("approval");
  });

  it("does not flag anything when only one meeting point field is skipped", () => {
    let s = tourZero();
    s = answer(s, "/tours/0/meetingPoint/lat", 4.5, src("4.5"));
    s = skip(s, "/tours/0/meetingPoint/lng");
    const checked = checkRecord(s, schema);
    expect(checked.invalid).toEqual({});
    expect(checked.step).toBe("approval");
  });

  it("still flags only the field that breaks a rule, in the tour that breaks it", () => {
    let s = tourZero();
    s = skip(s, "/tours/0/meetingPoint/lat");
    s = skip(s, "/tours/0/meetingPoint/lng");
    s = addItem(s, schema, "/tours");
    s = answer(s, "/tours/1/title", "Night walk", src("Night walk"));
    s = answer(s, "/tours/1/minGroup", 5, src("5"));
    s = answer(s, "/tours/1/maxGroup", 3, src("3"));
    s = skip(s, "/tours/1/meetingPoint/lat");
    s = skip(s, "/tours/1/meetingPoint/lng");

    const checked = checkRecord(s, schema);
    expect(checked.invalid).toEqual({ "/tours/1/maxGroup": "rule" });
    expect(checked.step).toBe("interviewing");
  });

  it("flags a confirmed meeting point value that breaks its own rule, and nothing else", () => {
    let s = tourZero();
    s = answer(s, "/tours/0/meetingPoint/lat", 123, src("123"));
    s = skip(s, "/tours/0/meetingPoint/lng");
    const checked = checkRecord(s, schema);
    expect(checked.invalid).toEqual({ "/tours/0/meetingPoint/lat": "rule" });
  });

  it("reaches approval once a rule flag is fixed, with the skipped object absent from the record", () => {
    let s = tourZero();
    s = skip(s, "/tours/0/meetingPoint/lat");
    s = skip(s, "/tours/0/meetingPoint/lng");
    s = change(s, "/tours/0/maxGroup", 1, src("1"));
    s = checkRecord(s, schema);
    expect(s.invalid).toEqual({ "/tours/0/maxGroup": "rule" });

    s = answer(s, "/tours/0/maxGroup", 9, src("9"));
    s = checkRecord(s, schema);
    expect(s.step).toBe("approval");
    expect(buildRecord(s)).toEqual({
      name: "Casa del Sol",
      tours: [{ title: "Sunrise hike", minGroup: 2, maxGroup: 9, price: 40 }],
    });
  });
});
