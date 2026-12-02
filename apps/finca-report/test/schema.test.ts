import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadSchema, pickText } from "@totophetbot/skeleton";

const raw: unknown = JSON.parse(
  readFileSync(new URL("../schema.json", import.meta.url), "utf8"),
);

// A fictional small cacao and fruit farm. Not a real business or person.
const plot = {
  name: "lote del rio",
  work: ["harvest", "weeding"],
  workNotes: "Cosecha de la manana, limpieza por la tarde.",
  harvest: [{ crop: "cacao", amount: 40, unit: "kg" }],
};

const record = {
  reportDate: "2026-03-14",
  plots: [plot],
  pests: [{ plot: "lote del rio", kind: "disease", name: "monilia", severity: "medium" }],
  weather: { summary: "mixed", notes: "Sol por la manana, lluvia a las tres." },
  workers: [
    { name: "Juan", hours: 8 },
    { name: "Maria", hours: 6 },
  ],
  inputs: [{ name: "abono organico", amount: 2, unit: "sack", plot: "lote del rio" }],
  problems: ["Se rompio una tijera de podar."],
  nextActions: ["Comprar una tijera nueva."],
};

const withWorker = (hours: number) => ({ ...record, workers: [{ name: "Juan", hours }] });
const withHarvest = (harvest: Record<string, unknown>[]) => ({
  ...record,
  plots: [{ ...plot, harvest }],
});

const ARRAYS = {
  "/plots": 1,
  "/plots/0/harvest": 1,
  "/pests": 1,
  "/workers": 1,
  "/inputs": 1,
};

describe("finca-report schema", () => {
  const schema = loadSchema(raw);
  const fields = schema.fields({ arrays: ARRAYS });

  it("loads without errors and has a stable id", () => {
    expect(schema.id).toContain("finca-report");
  });

  it("lists the required fields", () => {
    const byPath = new Map(fields.map((f) => [f.path, f]));
    for (const path of [
      "/reportDate",
      "/plots/0/name",
      "/plots/0/work",
      "/weather/summary",
      "/workers/0/name",
      "/workers/0/hours",
    ]) {
      expect(byPath.get(path), path).toBeDefined();
      expect(byPath.get(path)?.required, path).toBe(true);
    }
  });

  it("keeps the date first and the report parts in ask order", () => {
    const paths = fields.map((f) => f.path);
    expect(paths[0]).toBe("/reportDate");
    expect(paths.indexOf("/plots/0/name")).toBeLessThan(paths.indexOf("/weather/summary"));
    expect(paths.indexOf("/weather/summary")).toBeLessThan(paths.indexOf("/workers/0/hours"));
  });

  it("has a Spanish and an English question on every field", () => {
    expect(fields.length).toBeGreaterThan(0);
    for (const field of fields) {
      const { question, examples } = field.hint;
      expect(question, field.path).toBeDefined();
      expect(typeof pickText(question!, "es"), field.path).toBe("string");
      expect(typeof pickText(question!, "en"), field.path).toBe("string");
      expect(pickText(question!, "en"), field.path).not.toBe(pickText(question!, "es"));
      if (examples && typeof examples === "object" && !Array.isArray(examples)) {
        expect(Object.keys(examples).sort(), field.path).toEqual(["en", "es"]);
      }
    }
  });

  it("falls back to Spanish for the regional tags es-PA and es-419", () => {
    const hint = fields.find((f) => f.path === "/reportDate")!.hint;
    expect(pickText(hint.question!, "es-PA")).toBe(pickText(hint.question!, "es"));
    expect(pickText(hint.question!, "es-419")).toBe(pickText(hint.question!, "es"));
  });

  it("accepts a valid sample report", () => {
    expect(schema.validate(record)).toEqual({ ok: true });
  });

  it("accepts a report with the optional parts left out", () => {
    const { pests: _a, inputs: _b, problems: _c, nextActions: _d, ...minimal } = record;
    const noHarvest = { ...minimal, plots: [{ name: "lote alto", work: ["pruning"] }] };
    expect(schema.validate(noHarvest)).toEqual({ ok: true });
  });

  it("accepts exactly 14 hours for a worker", () => {
    expect(schema.validate(withWorker(14))).toEqual({ ok: true });
  });

  it("rejects 15 hours for a worker", () => {
    const result = schema.validate(withWorker(15));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.flatMap((i) => i.fields)).toContain("/workers/0/hours");
    }
  });

  it("rejects zero hours", () => {
    expect(schema.validate(withWorker(0)).ok).toBe(false);
  });

  it("rejects a harvest amount without a unit", () => {
    const result = schema.validate(withHarvest([{ crop: "cacao", amount: 40 }]));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.flatMap((i) => i.fields)).toContain("/plots/0/harvest/0/unit");
    }
  });

  it("accepts a harvest amount with a unit", () => {
    expect(schema.validate(withHarvest([{ crop: "banano", amount: 3, unit: "box" }]))).toEqual({
      ok: true,
    });
  });

  it("rejects a unit that is not in the list", () => {
    expect(schema.validate(withHarvest([{ crop: "cacao", amount: 2, unit: "bucket" }])).ok).toBe(
      false,
    );
  });

  it("rejects a date that does not exist", () => {
    expect(schema.validate({ ...record, reportDate: "2026-02-30" }).ok).toBe(false);
  });
});
