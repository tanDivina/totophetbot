import {
  isIsoDate,
  isPestKind,
  isSeverity,
  isUnit,
  isWeatherSummary,
  isWorkType,
  type PestKind,
  type Severity,
  type Unit,
  type WeatherSummary,
  type WorkType,
} from "../labels.js";

// A typed, defensive view of the approved record. A skipped field is absent from the record, so
// every property is optional. A value of the wrong type is dropped, never repaired.

export interface HarvestData {
  crop?: string;
  amount?: number;
  unit?: Unit;
}

export interface PlotData {
  name?: string;
  work?: WorkType[];
  workNotes?: string;
  harvest: HarvestData[];
}

export interface PestData {
  plot?: string;
  kind?: PestKind;
  name?: string;
  severity?: Severity;
  notes?: string;
}

export interface WorkerData {
  name?: string;
  hours?: number;
}

export interface InputData {
  name?: string;
  amount?: number;
  unit?: Unit;
  plot?: string;
}

export interface ReportData {
  /** A real `YYYY-MM-DD` date, or absent. */
  reportDate?: string;
  weather: { summary?: WeatherSummary; notes?: string };
  /** Only plots with at least one confirmed field. */
  plots: PlotData[];
  pests: PestData[];
  workers: WorkerData[];
  inputs: InputData[];
  problems: string[];
  nextActions: string[];
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string | undefined => (typeof v === "string" && v.trim() !== "" ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const objects = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "") : [];

/** Assign only defined values, so a missing field is a missing key. */
function compact<T extends object>(entries: { [K in keyof T]?: T[K] | undefined }): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(entries)) if (value !== undefined) out[key] = value;
  return out as T;
}

const hasContent = (value: object): boolean => Object.keys(value).length > 0;

function readPlot(raw: Obj): PlotData {
  const work = strings(raw["work"]).filter(isWorkType);
  const harvest = objects(raw["harvest"])
    .map((h) => {
      const unit = h["unit"];
      return compact<HarvestData>({
        crop: text(h["crop"]),
        amount: num(h["amount"]),
        unit: isUnit(unit) ? unit : undefined,
      });
    })
    .filter(hasContent);
  return {
    ...compact<Omit<PlotData, "harvest">>({
      name: text(raw["name"]),
      work: work.length > 0 ? work : undefined,
      workNotes: text(raw["workNotes"]),
    }),
    harvest,
  };
}

const plotHasContent = (plot: PlotData): boolean =>
  plot.name !== undefined || plot.work !== undefined || plot.workNotes !== undefined || plot.harvest.length > 0;

/** Read the approved record. Plots, pests, workers and inputs with no confirmed field are left out. */
export function readReport(record: Record<string, unknown>): ReportData {
  const date = record["reportDate"];
  const weather = isObj(record["weather"]) ? record["weather"] : {};
  const summary = weather["summary"];
  return {
    ...compact<{ reportDate: string }>({
      reportDate: typeof date === "string" && isIsoDate(date) ? date : undefined,
    }),
    weather: compact<ReportData["weather"]>({
      summary: isWeatherSummary(summary) ? summary : undefined,
      notes: text(weather["notes"]),
    }),
    plots: objects(record["plots"]).map(readPlot).filter(plotHasContent),
    pests: objects(record["pests"])
      .map((p) => {
        const kind = p["kind"];
        const severity = p["severity"];
        return compact<PestData>({
          plot: text(p["plot"]),
          kind: isPestKind(kind) ? kind : undefined,
          name: text(p["name"]),
          severity: isSeverity(severity) ? severity : undefined,
          notes: text(p["notes"]),
        });
      })
      .filter(hasContent),
    workers: objects(record["workers"])
      .map((w) => compact<WorkerData>({ name: text(w["name"]), hours: num(w["hours"]) }))
      .filter(hasContent),
    inputs: objects(record["inputs"])
      .map((i) => {
        const unit = i["unit"];
        return compact<InputData>({
          name: text(i["name"]),
          amount: num(i["amount"]),
          unit: isUnit(unit) ? unit : undefined,
          plot: text(i["plot"]),
        });
      })
      .filter(hasContent),
    problems: strings(record["problems"]),
    nextActions: strings(record["nextActions"]),
  };
}
