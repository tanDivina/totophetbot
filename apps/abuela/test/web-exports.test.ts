import { change, createSession } from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import { FILE_BASE, buildExports } from "../src/web/exports.js";
import { SAMPLE_VALUES, SOURCE, approvedSession, sampleSession, schema } from "./helpers/approved.js";

describe("buildExports (nothing is exported before approval)", () => {
  it("builds the recipe card and the JSON for an approved session", () => {
    const bundle = buildExports(sampleSession("en"), schema, "en");
    expect(bundle.ok).toBe(true);
    if (!bundle.ok) return;

    expect(bundle.card).toMatchObject({ kind: "markdown", fileName: `${FILE_BASE}.md`, mime: "text/markdown" });
    expect(bundle.json).toMatchObject({ kind: "json", fileName: `${FILE_BASE}.json`, mime: "application/json" });
    expect(bundle.card.content).toContain("# Arroz con leche de la Abuela Lola");
    expect(JSON.parse(bundle.json.content).recipe.dishName).toBe("Arroz con leche de la Abuela Lola");
    for (const file of [bundle.card, bundle.json]) expect(file.content.endsWith("\n")).toBe(true);
  });

  it("shows the person's own words next to the confirmed amount in the card, and keeps them in the JSON", () => {
    const bundle = buildExports(sampleSession("es"), schema, "es");
    if (!bundle.ok) throw new Error("expected exports");
    expect(bundle.card.content).toContain("- canela: una ramita (1 rama)");
    expect(bundle.card.content).toContain("- sal: un puñito");
    const record = JSON.parse(bundle.json.content) as { recipe: { ingredients: { original_words?: string }[] } };
    expect(record.recipe.ingredients.map((i) => i.original_words)).toEqual(["una ramita", "un puñito", "1 cup"]);
  });

  it("writes the card in the language it is asked for", () => {
    const es = buildExports(sampleSession("es"), schema, "es");
    const en = buildExports(sampleSession("en"), schema, "en");
    if (!es.ok || !en.ok) throw new Error("expected exports");
    expect(es.card.content).toContain("## Ingredientes");
    expect(en.card.content).toContain("## Ingredients");
  });

  it("writes the JSON with a two-space indent and a trailing newline, and the card with no em dash", () => {
    const bundle = buildExports(sampleSession("en"), schema, "en");
    if (!bundle.ok) throw new Error("expected exports");
    expect(bundle.card.content).not.toContain("\u2014");
    expect(bundle.json.content).toBe(`${JSON.stringify(JSON.parse(bundle.json.content), null, 2)}\n`);
  });

  it("refuses a session that is not approved, and builds no text", () => {
    const approved = sampleSession("en");
    const { approval: _approval, ...rest } = approved;
    expect(buildExports({ ...rest, step: "approval" }, schema, "en")).toEqual({ ok: false, code: "not-approved" });
    expect(buildExports(createSession(schema, { language: "en" }), schema, "en")).toEqual({
      ok: false,
      code: "not-approved",
    });
  });

  it("refuses a session that changed after approval", () => {
    const approved = sampleSession("en");
    const state = approved.fields["/recipe/servings"];
    if (state?.status !== "confirmed") throw new Error("expected confirmed servings");
    const edited = { ...approved, fields: { ...approved.fields, "/recipe/servings": { ...state, value: 99 } } };
    expect(buildExports(edited, schema, "en")).toEqual({ ok: false, code: "changed-since-approval" });
  });

  it("refuses again after a change made through the skeleton, which drops the approval", () => {
    const changed = change(sampleSession("en"), "/recipe/tips", "Different tip.", SOURCE);
    expect(changed.step).not.toBe("approved");
    expect(buildExports(changed, schema, "en")).toEqual({ ok: false, code: "not-approved" });
  });

  it("still exports when the browser cannot save: the session in memory is all the exports need", () => {
    // Storage is not an input of buildExports, so a failed save cannot block the exports (R10.8).
    const approved = approvedSession({ language: "es", values: { ...SAMPLE_VALUES }, ingredients: 3 });
    const bundle = buildExports(approved, schema, "es");
    expect(bundle.ok).toBe(true);
  });
});
