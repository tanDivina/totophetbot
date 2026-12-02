import type { FieldPath, LoadedSchema, Session } from "@totophetbot/skeleton";
import type { Lang } from "../labels.js";
import { displayValue, fieldKey, fieldName } from "../prompts/index.js";
import type { Strings } from "./strings.js";

// Row helpers for the web skin: which answers exist, how they are grouped for the review screen,
// and how a label or value reads in the session language. Pure, and they never change a value.

/** A confirmed or skipped field. The shape of a skeleton `SummaryRow`, so both can be grouped. */
export interface AnswerRow {
  path: FieldPath;
  status: "confirmed" | "skipped";
  value?: unknown;
}

/** Every confirmed and skipped field of the session, in ask order. */
export function answeredRows(session: Session, schema: LoadedSchema): AnswerRow[] {
  const rows: AnswerRow[] = [];
  for (const info of schema.fields(session)) {
    const state = session.fields[info.path];
    if (state?.status === "confirmed") rows.push({ path: info.path, status: "confirmed", value: state.value });
    else if (state?.status === "skipped") rows.push({ path: info.path, status: "skipped" });
  }
  return rows;
}

// Short row labels. A row sits under a heading that already names the plot, the person, the pest
// or the input, so "Cantidad" is enough. Keys are field paths without array indexes.
const ROW_LABELS: Record<Lang, Record<string, string>> = {
  es: {
    reportDate: "Fecha",
    "plots/name": "Lote",
    "plots/work": "Trabajo",
    "plots/workNotes": "Notas del trabajo",
    "plots/harvest/crop": "Cultivo",
    "plots/harvest/amount": "Cantidad",
    "plots/harvest/unit": "Unidad",
    "pests/plot": "Lote",
    "pests/kind": "Tipo",
    "pests/name": "Nombre",
    "pests/severity": "Gravedad",
    "pests/notes": "Notas",
    "weather/summary": "Clima",
    "weather/notes": "Notas del clima",
    "workers/name": "Nombre",
    "workers/hours": "Horas",
    "inputs/name": "Insumo",
    "inputs/amount": "Cantidad",
    "inputs/unit": "Unidad",
    "inputs/plot": "Lote",
    problems: "Problemas",
    nextActions: "Próximas acciones",
  },
  en: {
    reportDate: "Date",
    "plots/name": "Plot",
    "plots/work": "Work",
    "plots/workNotes": "Work notes",
    "plots/harvest/crop": "Crop",
    "plots/harvest/amount": "Amount",
    "plots/harvest/unit": "Unit",
    "pests/plot": "Plot",
    "pests/kind": "Kind",
    "pests/name": "Name",
    "pests/severity": "Severity",
    "pests/notes": "Notes",
    "weather/summary": "Weather",
    "weather/notes": "Weather notes",
    "workers/name": "Name",
    "workers/hours": "Hours",
    "inputs/name": "Input",
    "inputs/amount": "Amount",
    "inputs/unit": "Unit",
    "inputs/plot": "Plot",
    problems: "Problems",
    nextActions: "Next actions",
  },
};

/** Every field key that has a row label, so a test can compare the table with the prompts' field names. */
export const ROW_LABEL_KEYS: readonly string[] = Object.keys(ROW_LABELS.es);

const capitalize = (text: string): string => (text === "" ? text : text.charAt(0).toUpperCase() + text.slice(1));

/** "Cantidad", from the field's short label in the session language. */
export function rowLabel(path: FieldPath, lang: Lang): string {
  return ROW_LABELS[lang][fieldKey(path)] ?? capitalize(fieldName(path, lang));
}

/** A stored value as the person reads it. Skipped rows have no value. */
export function rowValue(row: AnswerRow, lang: Lang): string | undefined {
  return row.status === "confirmed" ? displayValue(row.path, row.value, lang) : undefined;
}

export interface Progress {
  done: number;
  total: number;
}

/** Required fields that are confirmed or skipped, out of all required fields known so far. */
export function progressOf(session: Session, schema: LoadedSchema): Progress {
  let done = 0;
  let total = 0;
  for (const info of schema.fields(session)) {
    if (!info.required) continue;
    total += 1;
    const status = session.fields[info.path]?.status;
    if (status === "confirmed" || status === "skipped") done += 1;
  }
  return { done, total };
}

// ---------------------------------------------------------------- review sections

export interface Block {
  key: string;
  /** Heading of the block, such as "Cosecha 2". Absent when the section heading says it all. */
  title?: string;
  rows: AnswerRow[];
}

export interface Section {
  key: string;
  title: string;
  blocks: Block[];
}

const PLOT_HARVEST = /^\/plots\/(\d+)\/harvest\/(\d+)\//;
const PLOT_ROW = /^\/plots\/(\d+)\//;
const ITEM_ROW = /^\/(pests|workers|inputs)\/(\d+)\//;

/** Add `row` to the list stored under `key`, keeping first-seen order of keys. */
function push<K>(map: Map<K, AnswerRow[]>, key: K, row: AnswerRow): void {
  const list = map.get(key);
  if (list) list.push(row);
  else map.set(key, [row]);
}

const byKey = <K extends number>(map: Map<K, AnswerRow[]>): [K, AnswerRow[]][] =>
  [...map.entries()].sort((a, b) => a[0] - b[0]);

/** A confirmed text value of a row list, such as a plot name. */
function confirmedText(rows: readonly AnswerRow[], key: string): string | undefined {
  const row = rows.find((r) => r.status === "confirmed" && fieldKey(r.path) === key);
  return typeof row?.value === "string" && row.value.trim() !== "" ? row.value.replace(/\s+/g, " ").trim() : undefined;
}

/**
 * Group the answers for the review screen: the day (date and weather), one section per plot
 * with its harvests, then pests, workers, inputs, and the problems and next actions.
 * A section is left out when it has no row.
 */
export function buildSections(rows: readonly AnswerRow[], t: Strings): Section[] {
  const day: AnswerRow[] = [];
  const notes: AnswerRow[] = [];
  const plots = new Map<number, AnswerRow[]>();
  const harvests = new Map<number, Map<number, AnswerRow[]>>();
  const items: Record<"pests" | "workers" | "inputs", Map<number, AnswerRow[]>> = {
    pests: new Map(),
    workers: new Map(),
    inputs: new Map(),
  };

  for (const row of rows) {
    const harvest = PLOT_HARVEST.exec(row.path);
    const plot = PLOT_ROW.exec(row.path);
    const item = ITEM_ROW.exec(row.path);
    if (harvest?.[1] !== undefined && harvest[2] !== undefined) {
      const plotIndex = Number(harvest[1]);
      const byHarvest = harvests.get(plotIndex) ?? new Map<number, AnswerRow[]>();
      push(byHarvest, Number(harvest[2]), row);
      harvests.set(plotIndex, byHarvest);
      // Make sure the plot has a section even when only its harvest was answered.
      if (!plots.has(plotIndex)) plots.set(plotIndex, []);
    } else if (plot?.[1] !== undefined) {
      push(plots, Number(plot[1]), row);
    } else if (item?.[1] !== undefined && item[2] !== undefined) {
      push(items[item[1] as "pests" | "workers" | "inputs"], Number(item[2]), row);
    } else if (row.path === "/problems" || row.path === "/nextActions") {
      notes.push(row);
    } else {
      day.push(row);
    }
  }

  const sections: Section[] = [];
  if (day.length > 0) sections.push({ key: "day", title: t.sectionDay, blocks: [{ key: "day", rows: day }] });

  for (const [plotIndex, plotRows] of byKey(plots)) {
    const blocks: Block[] = [];
    if (plotRows.length > 0) blocks.push({ key: `plot-${plotIndex}`, rows: plotRows });
    const byHarvest = harvests.get(plotIndex);
    if (byHarvest) {
      const sorted = byKey(byHarvest);
      for (const [harvestIndex, harvestRows] of sorted) {
        blocks.push({
          key: `plot-${plotIndex}-harvest-${harvestIndex}`,
          title: t.harvestBlock(harvestIndex + 1, sorted.length > 1),
          rows: harvestRows,
        });
      }
    }
    sections.push({
      key: `plot-${plotIndex}`,
      title: t.plotHeading(plotIndex + 1, confirmedText(plotRows, "plots/name")),
      blocks,
    });
  }

  const itemSection = (kind: "pests" | "workers" | "inputs", title: string, itemTitle: (n: number) => string): void => {
    const sorted = byKey(items[kind]);
    if (sorted.length === 0) return;
    sections.push({
      key: kind,
      title,
      blocks: sorted.map(([index, list]) => ({
        key: `${kind}-${index}`,
        ...(sorted.length > 1 ? { title: itemTitle(index + 1) } : {}),
        rows: list,
      })),
    });
  };
  itemSection("pests", t.sectionPests, t.pestItem);
  itemSection("workers", t.sectionWorkers, t.workerItem);
  itemSection("inputs", t.sectionInputs, t.inputItem);

  if (notes.length > 0) sections.push({ key: "notes", title: t.sectionNotes, blocks: [{ key: "notes", rows: notes }] });
  return sections;
}
