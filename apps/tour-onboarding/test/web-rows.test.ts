import { addItem, buildSummary, change, createSession, skip } from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import { answeredRows, groupRows, progressOf, rowLabel, rowValue, tourName } from "../src/web/rows.js";
import { SOURCE, fullSession, schema } from "./helpers/approved.js";

describe("answeredRows", () => {
  it("lists confirmed and skipped fields in ask order, and nothing else", () => {
    let session = createSession(schema, { language: "en" });
    session = change(session, "/operator/contact", "WhatsApp +593 99 000 0000", SOURCE);
    session = change(session, "/operator/businessName", "Sendero Verde Tours", SOURCE);
    session = skip(session, "/operator/paymentMethods");

    const rows = answeredRows(session, schema);
    expect(rows.map((r) => [r.path, r.status])).toEqual([
      ["/operator/businessName", "confirmed"],
      ["/operator/contact", "confirmed"],
      ["/operator/paymentMethods", "skipped"],
    ]);
    expect(rows[0]).toMatchObject({ value: "Sendero Verde Tours" });
    expect(Object.hasOwn(rows[2] ?? {}, "value")).toBe(false);
  });

  it("matches the skeleton summary rows for a settled session", () => {
    const session = fullSession("en");
    const built = buildSummary(session, schema);
    if (!built.ok) throw new Error("expected a summary");
    expect(answeredRows(session, schema).map((r) => r.path)).toEqual(built.summary.rows.map((r) => r.path));
  });
});

describe("groupRows", () => {
  it("splits the operator's rows from one group per tour, in tour order", () => {
    let session = createSession(schema, { language: "en" });
    session = addItem(session, schema, "/tours");
    session = change(session, "/tours/1/name", "Second", SOURCE);
    session = change(session, "/tours/0/name", "First", SOURCE);
    session = change(session, "/operator/businessName", "Sendero Verde Tours", SOURCE);

    const grouped = groupRows(answeredRows(session, schema));
    expect(grouped.operator.map((r) => r.path)).toEqual(["/operator/businessName"]);
    expect(grouped.tours.map((g) => g.index)).toEqual([0, 1]);
    expect(tourName(grouped.tours[0]?.rows ?? [])).toBe("First");
    expect(tourName(grouped.tours[1]?.rows ?? [])).toBe("Second");
  });

  it("has no tour group when no tour field is answered", () => {
    const session = change(createSession(schema, { language: "en" }), "/operator/businessName", "X", SOURCE);
    expect(groupRows(answeredRows(session, schema)).tours).toEqual([]);
  });

  it("gives no tour name when the name is skipped or missing", () => {
    expect(tourName([])).toBeUndefined();
    expect(tourName([{ path: "/tours/0/name", status: "skipped" }])).toBeUndefined();
    expect(tourName([{ path: "/tours/0/name", status: "confirmed", value: "  Two   words " }])).toBe("Two words");
  });
});

describe("labels and values in the session language", () => {
  it("names a field in English and Spanish", () => {
    expect(rowLabel("/tours/0/meetingPoint/place", "en")).toBe("Meeting place");
    expect(rowLabel("/tours/3/meetingPoint/place", "es")).toBe("Lugar de encuentro");
  });

  it("shows stored values the way the person reads them", () => {
    expect(rowValue({ path: "/tours/0/durationMinutes", status: "confirmed", value: 180 }, "en")).toBe("3 hours");
    expect(rowValue({ path: "/tours/0/durationMinutes", status: "confirmed", value: 180 }, "es")).toBe("3 horas");
    expect(rowValue({ path: "/tours/0/days", status: "confirmed", value: ["monday", "saturday"] }, "es")).toBe(
      "lunes, sábado",
    );
    expect(rowValue({ path: "/tours/0/maxGroup", status: "confirmed", value: 8 }, "en")).toBe("8 people");
  });

  it("has no text for a skipped row", () => {
    expect(rowValue({ path: "/tours/0/weatherPolicy", status: "skipped" }, "en")).toBeUndefined();
  });
});

describe("progressOf", () => {
  it("counts settled required fields out of all required fields known so far", () => {
    let session = createSession(schema, { language: "en" });
    const empty = progressOf(session, schema);
    expect(empty.done).toBe(0);
    expect(empty.total).toBe(schema.fields(session).filter((f) => f.required).length);

    session = change(session, "/operator/businessName", "Sendero Verde Tours", SOURCE);
    session = skip(session, "/operator/contact");
    // An optional field does not count.
    session = change(session, "/tours/0/fitnessNotes", "Easy", SOURCE);
    expect(progressOf(session, schema)).toEqual({ done: 2, total: empty.total });
  });

  it("grows when a tour is added", () => {
    const session = createSession(schema, { language: "en" });
    const one = progressOf(session, schema).total;
    const two = progressOf(addItem(session, schema, "/tours"), schema).total;
    expect(two).toBeGreaterThan(one);
  });

  it("is complete for an approved session", () => {
    const { done, total } = progressOf(fullSession("en"), schema);
    expect(done).toBe(total);
  });
});
