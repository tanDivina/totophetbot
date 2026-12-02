import { describe, expect, it } from "vitest";
import { buildExports } from "../src/web/exports.js";
import { approvedSession, fullSession, fullTourValues, OPERATOR_VALUES, schema } from "./helpers/approved.js";

describe("buildExports", () => {
  it("builds the four exports for an approved session", () => {
    const bundle = buildExports(fullSession("en"), schema, "en");
    expect(bundle.ok).toBe(true);
    if (!bundle.ok) return;

    expect(bundle.json).toMatchObject({ kind: "json", fileName: "tour-listing.json", mime: "application/json" });
    expect(bundle.markdown).toMatchObject({ kind: "markdown", fileName: "tour-listing.md" });
    expect(bundle.jsonLd).toMatchObject({ kind: "json-ld", fileName: "tour-listing.jsonld" });
    expect(bundle.whatsapp).toHaveLength(1);
    expect(bundle.whatsapp[0]).toMatchObject({ kind: "whatsapp", tourIndex: 0, tourLabel: "Sunrise walk to the waterfall" });

    expect(JSON.parse(bundle.json.content).operator.businessName).toBe("Sendero Verde Tours");
    expect(bundle.markdown.content).toContain("# Sunrise walk to the waterfall");
    const jsonLd = JSON.parse(bundle.jsonLd.content) as { "@type": string }[];
    expect(jsonLd.map((x) => x["@type"])).toEqual(["TouristTrip"]);
    for (const file of [bundle.json, bundle.markdown, bundle.jsonLd, ...bundle.whatsapp]) {
      expect(file.content.endsWith("\n")).toBe(true);
    }
  });

  it("writes the listing in the language it is asked for", () => {
    const es = buildExports(fullSession("es"), schema, "es");
    if (!es.ok) throw new Error("expected exports");
    expect(es.markdown.content).toContain("Duración");
    expect(es.whatsapp[0]?.content).toContain("Punto de encuentro");
  });

  it("makes one WhatsApp text per tour, with its own file name", () => {
    const session = approvedSession({
      tours: 2,
      values: { ...OPERATOR_VALUES, ...fullTourValues(0), ...fullTourValues(1, "Night walk") },
    });
    const bundle = buildExports(session, schema, "en");
    if (!bundle.ok) throw new Error("expected exports");
    expect(bundle.whatsapp.map((f) => f.fileName)).toEqual([
      "tour-listing-whatsapp-tour-1.txt",
      "tour-listing-whatsapp-tour-2.txt",
    ]);
    expect(bundle.whatsapp.map((f) => f.tourLabel)).toEqual(["Sunrise walk to the waterfall", "Night walk"]);
  });

  it("gives a plain-text WhatsApp message, with no Markdown characters added by the template", () => {
    const bundle = buildExports(fullSession("en"), schema, "en");
    if (!bundle.ok) throw new Error("expected exports");
    expect(bundle.whatsapp[0]?.content).not.toMatch(/[*_#]/);
  });

  it("refuses a session that is not approved", () => {
    const approved = fullSession("en");
    const { approval: _approval, ...rest } = approved;
    expect(buildExports({ ...rest, step: "approval" }, schema, "en")).toEqual({ ok: false, code: "not-approved" });
  });

  it("refuses a session that changed after approval", () => {
    const approved = fullSession("en");
    const state = approved.fields["/tours/0/pricePerPerson"];
    if (state?.status !== "confirmed") throw new Error("expected a confirmed price");
    const edited = {
      ...approved,
      fields: { ...approved.fields, "/tours/0/pricePerPerson": { ...state, value: 1 } },
    };
    expect(buildExports(edited, schema, "en")).toEqual({ ok: false, code: "changed-since-approval" });
  });
});
