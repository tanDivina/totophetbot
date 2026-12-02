import { isWeekday, type Weekday } from "../labels.js";

// A typed, defensive view of the approved record. Every property is optional because a skipped
// field is absent from the record. Values of the wrong type are dropped, never repaired.

export interface OperatorData {
  businessName?: string;
  contact?: string;
  languagesSpoken?: string[];
  paymentMethods?: string[];
}

export interface TourData {
  name?: string;
  description?: string;
  durationMinutes?: number;
  days?: Weekday[];
  startTimes?: string[];
  meetingPlace?: string;
  meetingDirections?: string;
  pickupOptions?: string[];
  pricePerPerson?: number;
  currency?: string;
  childrenPolicy?: string;
  minGroup?: number;
  maxGroup?: number;
  included?: string[];
  notIncluded?: string[];
  whatToBring?: string[];
  fitnessNotes?: string;
  weatherPolicy?: string;
  cancellationPolicy?: string;
}

export interface TourEntry {
  /** Index in the record's `tours` array, so a listing can be matched to the session path. */
  index: number;
  tour: TourData;
}

export interface Listing {
  operator: OperatorData;
  tours: TourEntry[];
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string | undefined => (typeof v === "string" && v.trim() !== "" ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const strings = (v: unknown): string[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const items = v.filter((x): x is string => typeof x === "string" && x.trim() !== "");
  return items.length > 0 ? items : undefined;
};

/** Assign only defined values, so `toEqual` and key checks see no `undefined` properties. */
function compact<T extends object>(entries: { [K in keyof T]?: T[K] | undefined }): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(entries)) if (value !== undefined) out[key] = value;
  return out as T;
}

function readOperator(raw: unknown): OperatorData {
  const o = isObj(raw) ? raw : {};
  return compact<OperatorData>({
    businessName: text(o["businessName"]),
    contact: text(o["contact"]),
    languagesSpoken: strings(o["languagesSpoken"]),
    paymentMethods: strings(o["paymentMethods"]),
  });
}

function readTour(raw: unknown): TourData {
  const t = isObj(raw) ? raw : {};
  const meeting = isObj(t["meetingPoint"]) ? t["meetingPoint"] : {};
  const days = strings(t["days"])?.filter(isWeekday);
  return compact<TourData>({
    name: text(t["name"]),
    description: text(t["description"]),
    durationMinutes: num(t["durationMinutes"]),
    days: days && days.length > 0 ? days : undefined,
    startTimes: strings(t["startTimes"]),
    meetingPlace: text(meeting["place"]),
    meetingDirections: text(meeting["directions"]),
    pickupOptions: strings(t["pickupOptions"]),
    pricePerPerson: num(t["pricePerPerson"]),
    currency: text(t["currency"]),
    childrenPolicy: text(t["childrenPolicy"]),
    minGroup: num(t["minGroup"]),
    maxGroup: num(t["maxGroup"]),
    included: strings(t["included"]),
    notIncluded: strings(t["notIncluded"]),
    whatToBring: strings(t["whatToBring"]),
    fitnessNotes: text(t["fitnessNotes"]),
    weatherPolicy: text(t["weatherPolicy"]),
    cancellationPolicy: text(t["cancellationPolicy"]),
  });
}

/** Read the approved record. A tour with no confirmed field is left out. */
export function readListing(record: Record<string, unknown>): Listing {
  const rawTours = Array.isArray(record["tours"]) ? record["tours"] : [];
  const tours: TourEntry[] = [];
  rawTours.forEach((raw, index) => {
    const tour = readTour(raw);
    if (Object.keys(tour).length > 0) tours.push({ index, tour });
  });
  return { operator: readOperator(record["operator"]), tours };
}

export const isUrl = (value: string): boolean => /^https?:\/\/\S+$/i.test(value.trim());

/** Collapse line breaks and runs of spaces, for values placed on a single line. */
export const oneLine = (value: string): string => value.replace(/\s+/g, " ").trim();
