import { describe, expect, it } from "vitest";
import { FIELD_KEYS } from "../src/prompts/index.js";
import { ROW_LABEL_KEYS, buildSections, rowLabel, rowValue, type AnswerRow } from "../src/web/rows.js";
import { STRINGS } from "../src/web/strings.js";

const t = STRINGS.es;

const confirmed = (path: string, value: unknown): AnswerRow => ({ path, status: "confirmed", value });

describe("row labels", () => {
  it("cover every field the interview names, in both languages", () => {
    expect([...ROW_LABEL_KEYS].sort()).toEqual([...FIELD_KEYS].sort());
    for (const key of FIELD_KEYS) {
      expect(rowLabel(`/${key}`, "es").length, key).toBeGreaterThan(0);
      expect(rowLabel(`/${key}`, "en").length, key).toBeGreaterThan(0);
    }
  });

  it("ignore array indexes", () => {
    expect(rowLabel("/plots/2/harvest/1/amount", "es")).toBe("Cantidad");
    expect(rowLabel("/plots/2/harvest/1/amount", "en")).toBe("Amount");
  });

  it("show values the way the person reads them, and skipped rows as no value", () => {
    expect(rowValue(confirmed("/plots/0/harvest/0/unit", "sack"), "es")).toBe("sacos");
    expect(rowValue(confirmed("/workers/0/hours", 8), "es")).toBe("8 horas");
    expect(rowValue({ path: "/plots/0/workNotes", status: "skipped" }, "es")).toBeUndefined();
  });
});

describe("review sections", () => {
  const rows: AnswerRow[] = [
    confirmed("/reportDate", "2026-03-14"),
    confirmed("/plots/0/name", "lote alto"),
    confirmed("/plots/0/work", ["pruning", "weeding"]),
    confirmed("/plots/0/harvest/0/crop", "cacao"),
    confirmed("/plots/0/harvest/0/amount", 40),
    confirmed("/plots/0/harvest/0/unit", "kg"),
    confirmed("/plots/1/name", "lote del río"),
    confirmed("/plots/1/work", ["harvest"]),
    confirmed("/pests/0/name", "monilia"),
    confirmed("/pests/1/name", "escoba de bruja"),
    confirmed("/weather/summary", "rain"),
    confirmed("/workers/0/name", "Juan"),
    confirmed("/workers/0/hours", 8),
    confirmed("/inputs/0/name", "abono orgánico"),
    confirmed("/problems", ["Se rompió una tijera"]),
  ];

  it("make one section per plot between the day and the pests", () => {
    const sections = buildSections(rows, t);
    expect(sections.map((s) => s.key)).toEqual(["day", "plot-0", "plot-1", "pests", "workers", "inputs", "notes"]);
    expect(sections.map((s) => s.title)).toEqual([
      "El día",
      "Lote 1: lote alto",
      "Lote 2: lote del río",
      "Plagas y enfermedades",
      "Personal",
      "Insumos",
      "Problemas y próximas acciones",
    ]);
  });

  it("keep the date and the weather together under the day", () => {
    const day = buildSections(rows, t)[0];
    expect(day?.blocks.flatMap((b) => b.rows.map((r) => r.path))).toEqual(["/reportDate", "/weather/summary"]);
  });

  it("put the harvest of a plot in a block of its own under that plot", () => {
    const plot = buildSections(rows, t)[1];
    expect(plot?.blocks.map((b) => b.title)).toEqual([undefined, "Cosecha"]);
    expect(plot?.blocks[1]?.rows.map((r) => r.path)).toEqual([
      "/plots/0/harvest/0/crop",
      "/plots/0/harvest/0/amount",
      "/plots/0/harvest/0/unit",
    ]);
  });

  it("number the items of a section only when there are several", () => {
    const sections = buildSections(rows, t);
    expect(sections.find((s) => s.key === "pests")?.blocks.map((b) => b.title)).toEqual([
      "Plaga o enfermedad 1",
      "Plaga o enfermedad 2",
    ]);
    expect(sections.find((s) => s.key === "workers")?.blocks.map((b) => b.title)).toEqual([undefined]);
  });

  it("leave out a section with no row, and give an unnamed plot its number", () => {
    expect(buildSections([], t)).toEqual([]);
    const sections = buildSections([confirmed("/plots/0/work", ["pruning"])], t);
    expect(sections.map((s) => s.title)).toEqual(["Lote 1"]);
  });

  it("keep a plot that has only a harvest answered", () => {
    const sections = buildSections([confirmed("/plots/0/harvest/0/crop", "cacao")], t);
    expect(sections.map((s) => s.key)).toEqual(["plot-0"]);
  });
});
