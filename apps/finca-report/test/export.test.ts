import { readFileSync } from "node:fs";
import {
  addItem,
  approveSession,
  buildRecord,
  change,
  checkRecord,
  createSession,
  loadSchema,
  skip,
  type FieldPath,
  type Session,
  type Source,
} from "@totophetbot/skeleton";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  ExportError,
  exportFiles,
  exportJson,
  exportMarkdown,
  exportWhatsApp,
  reportFileName,
} from "../src/export/index.js";
import {
  LABELS,
  PEST_KINDS,
  SEVERITIES,
  UNITS,
  WEATHER_SUMMARIES,
  WORK_TYPES,
  formatDate,
  formatNumber,
  type Lang,
} from "../src/labels.js";

// Exports of the finca report: JSON, dated Markdown, short WhatsApp text. All three are built by
// code from the approved record. Sessions are built with the skeleton's own transitions.

const schema = loadSchema(JSON.parse(readFileSync(new URL("../schema.json", import.meta.url), "utf8")) as unknown);

const SOURCE: Source = { kind: "reply", turn: 0, quote: "test reply" };
const APPROVED_AT = "2026-12-02T00:00:00.000Z";

interface Settled {
  /** At step "approval": complete, but not approved. */
  pending: Session;
  approved: Session;
}

interface SettleOptions {
  language?: string;
  /** Item count per array of objects, such as `{ "/plots": 2, "/plots/0/harvest": 2 }`. */
  counts?: Record<FieldPath, number>;
  /** Fields to confirm. */
  values: Record<FieldPath, unknown>;
  /** Fields to skip. Every other field stays empty. */
  skipped?: readonly FieldPath[];
}

/** Build a session with the skeleton's transitions and take it through approval. */
function settle(options: SettleOptions): Settled {
  let session = createSession(schema, { language: options.language ?? "es" });
  const counts = options.counts ?? {};
  // A parent array is extended before the arrays inside its items.
  const arrays = Object.keys(counts).sort((a, b) => a.length - b.length || a.localeCompare(b));
  for (const path of arrays) {
    for (let n = 1; n < (counts[path] ?? 1); n++) session = addItem(session, schema, path);
  }
  const skipped = new Set(options.skipped ?? []);
  for (const info of schema.fields(session)) {
    if (Object.hasOwn(options.values, info.path)) {
      session = change(session, info.path, options.values[info.path], SOURCE);
    } else if (skipped.has(info.path)) {
      session = skip(session, info.path);
    }
  }
  const pending = checkRecord(session, schema);
  if (pending.step !== "approval") {
    // A test builder bug, not a product failure. The message names paths, never values.
    throw new Error(
      `test session did not reach approval (step ${pending.step}, invalid: ${Object.keys(pending.invalid).join(", ")})`,
    );
  }
  return { pending, approved: approveSession(pending, schema, APPROVED_AT) };
}

const codeOf = (run: () => unknown): string | undefined => {
  try {
    run();
  } catch (error) {
    if (error instanceof ExportError) return error.code;
    throw error;
  }
  return undefined;
};

/** Every way to read the approved record. Each one must refuse the same sessions. */
const EXPORTERS: Record<string, (session: Session, lang?: Lang) => unknown> = {
  exportJson: (session) => exportJson(session, schema),
  exportMarkdown: (session, lang) => exportMarkdown(session, schema, lang),
  exportWhatsApp: (session, lang) => exportWhatsApp(session, schema, lang),
  exportFiles: (session, lang) => exportFiles(session, schema, lang),
};

// ---------------------------------------------------------------- a fictional farm

// Finca Los Higuerones is fictional, and so are the workers. Values carry no accents so the
// expected text below is plain ASCII, apart from what the labels and the date formatter write.
const SAMPLE_COUNTS = { "/plots": 2, "/plots/0/harvest": 2, "/workers": 2 };
const SAMPLE_VALUES: Record<FieldPath, unknown> = {
  "/reportDate": "2026-03-14",
  "/plots/0/name": "lote del rio",
  "/plots/0/work": ["harvest", "weeding"],
  "/plots/0/workNotes": "Cosecha de la manana.",
  "/plots/0/harvest/0/crop": "cacao",
  "/plots/0/harvest/0/amount": 40,
  "/plots/0/harvest/0/unit": "kg",
  "/plots/0/harvest/1/crop": "banano",
  "/plots/0/harvest/1/amount": 3,
  "/plots/0/harvest/1/unit": "box",
  "/plots/1/name": "lote alto",
  "/plots/1/work": ["pruning"],
  "/plots/1/harvest/0/crop": "cacao",
  "/plots/1/harvest/0/amount": 12,
  "/plots/1/harvest/0/unit": "kg",
  "/pests/0/plot": "lote del rio",
  "/pests/0/kind": "disease",
  "/pests/0/name": "monilia",
  "/pests/0/severity": "medium",
  "/pests/0/notes": "Afecta unas diez mazorcas",
  "/weather/summary": "mixed",
  "/weather/notes": "Sol por la manana, lluvia a las tres",
  "/workers/0/name": "Juan",
  "/workers/0/hours": 8,
  "/workers/1/name": "Maria",
  "/workers/1/hours": 6.5,
  "/inputs/0/name": "abono organico",
  "/inputs/0/amount": 2,
  "/inputs/0/unit": "sack",
  "/inputs/0/plot": "lote del rio",
  "/problems": ["Se rompio una tijera de podar"],
  "/nextActions": ["Comprar una tijera nueva"],
};

const sample = (language = "es"): Session =>
  settle({ language, counts: SAMPLE_COUNTS, values: SAMPLE_VALUES }).approved;

/** The smallest record the schema accepts, plus extra values. */
function minimal(
  extra: Record<FieldPath, unknown> = {},
  skipped: readonly FieldPath[] = [],
  counts: Record<FieldPath, number> = {},
): Settled {
  const values: Record<FieldPath, unknown> = {
    "/reportDate": "2026-03-14",
    "/plots/0/name": "lote alto",
    "/plots/0/work": ["pruning"],
    "/weather/summary": "sunny",
    "/workers/0/name": "Juan",
    "/workers/0/hours": 8,
    ...extra,
  };
  // A skipped field has no value.
  for (const path of skipped) delete values[path];
  return settle({ counts, values, skipped });
}

const EXPECTED_MARKDOWN_EN = `# Field report: March 14, 2026

## Weather

Mixed. Sol por la manana, lluvia a las tres

## Plots

### lote del rio

- Work: harvest, weeding
- Notes: Cosecha de la manana.
- Harvest: 40 kg of cacao
- Harvest: 3 boxes of banano

### lote alto

- Work: pruning
- Harvest: 12 kg of cacao

## Pests and diseases

- monilia (disease) in lote del rio. Severity: medium. Afecta unas diez mazorcas

## Workers

| Person | Hours |
|---|---|
| Juan | 8 |
| Maria | 6.5 |

## Inputs

- abono organico: 2 sacks in lote del rio

## Problems

- Se rompio una tijera de podar

## Next actions

- Comprar una tijera nueva

## Day totals

- Total hours: 14.5
- Harvest: 52 kg of cacao
- Harvest: 3 boxes of banano
`;

const EXPECTED_MARKDOWN_ES = `# Informe de campo: 14 de marzo de 2026

## Clima

Mezclado. Sol por la manana, lluvia a las tres

## Lotes

### lote del rio

- Trabajo: cosecha, deshierbe
- Notas: Cosecha de la manana.
- Cosecha: 40 kg de cacao
- Cosecha: 3 cajas de banano

### lote alto

- Trabajo: poda
- Cosecha: 12 kg de cacao

## Plagas y enfermedades

- monilia (enfermedad) en lote del rio. Gravedad: media. Afecta unas diez mazorcas

## Personal

| Persona | Horas |
|---|---|
| Juan | 8 |
| Maria | 6,5 |

## Insumos

- abono organico: 2 sacos en lote del rio

## Problemas

- Se rompio una tijera de podar

## Próximas acciones

- Comprar una tijera nueva

## Totales del día

- Total de horas: 14,5
- Cosecha: 52 kg de cacao
- Cosecha: 3 cajas de banano
`;

const EXPECTED_WHATSAPP_EN = `Field report: March 14, 2026

Weather: mixed

lote del rio
Work: harvest, weeding
Harvest: 40 kg of cacao
Harvest: 3 boxes of banano

lote alto
Work: pruning
Harvest: 12 kg of cacao

Pests and diseases
- monilia (disease) in lote del rio. Severity: medium

Inputs
- abono organico: 2 sacks in lote del rio

Day totals
Total hours: 14.5
Harvest: 52 kg of cacao
Harvest: 3 boxes of banano

Problems
- Se rompio una tijera de podar

Next actions
- Comprar una tijera nueva
`;

// ---------------------------------------------------------------- the three exports

describe("exportMarkdown", () => {
  it("writes the dated report in English, one section per plot and day totals", () => {
    expect(exportMarkdown(sample("en"), schema)).toBe(EXPECTED_MARKDOWN_EN);
  });

  it("writes the dated report in Spanish", () => {
    expect(exportMarkdown(sample("es"), schema)).toBe(EXPECTED_MARKDOWN_ES);
  });

  it("follows the session language, and a regional tag falls back to its language", () => {
    expect(exportMarkdown(sample("es-PA"), schema)).toBe(EXPECTED_MARKDOWN_ES);
    expect(exportMarkdown(sample("en-US"), schema)).toBe(EXPECTED_MARKDOWN_EN);
  });

  it("lets the caller choose another language than the session language", () => {
    expect(exportMarkdown(sample("es"), schema, "en")).toBe(EXPECTED_MARKDOWN_EN);
  });

  it("is built by code: the same session gives the same text", () => {
    const session = sample();
    expect(exportMarkdown(session, schema)).toBe(exportMarkdown(session, schema));
  });

  it("adds harvest amounts only when crop and unit are the same", () => {
    const { approved } = minimal(
      {
        "/plots/0/harvest/0/crop": "Cacao",
        "/plots/0/harvest/0/amount": 10,
        "/plots/0/harvest/0/unit": "kg",
        "/plots/0/harvest/1/crop": "cacao",
        "/plots/0/harvest/1/amount": 5,
        "/plots/0/harvest/1/unit": "kg",
        "/plots/0/harvest/2/crop": "cacao",
        "/plots/0/harvest/2/amount": 2,
        "/plots/0/harvest/2/unit": "sack",
      },
      [],
      { "/plots/0/harvest": 3 },
    );
    const lines = exportMarkdown(approved, schema, "en").split("\n");
    const totals = lines.slice(lines.indexOf("## Day totals"));
    expect(totals).toContain("- Harvest: 15 kg of Cacao");
    expect(totals).toContain("- Harvest: 2 sacks of cacao");
    expect(totals.filter((line) => line.startsWith("- Harvest:"))).toHaveLength(2);
  });

  it("leaves out a section with no data, with its heading", () => {
    const md = exportMarkdown(minimal().approved, schema, "en");
    for (const heading of ["Pests and diseases", "Inputs", "Problems", "Next actions"]) {
      expect(md).not.toContain(`## ${heading}`);
    }
    expect(md).toContain("## Weather\n\nSunny\n");
    expect(md).toContain("## Plots");
    expect(md).toContain("## Workers");
    expect(md).toContain("## Day totals");
    expect(md).toContain("- Total hours: 8");
    expect(md).not.toContain("- Harvest:");
  });

  it("names a plot by its position when the name was skipped", () => {
    const { approved } = minimal({}, ["/plots/0/name"]);
    expect(exportMarkdown(approved, schema, "en")).toContain("### Plot 1");
    expect(exportMarkdown(approved, schema, "es")).toContain("### Lote 1");
  });

  it("takes the date from the record only, and prints no date when it was skipped", () => {
    const { approved } = minimal({}, ["/reportDate"]);
    const md = exportMarkdown(approved, schema, "en");
    expect(md.split("\n")[0]).toBe("# Field report");
    expect(md).not.toMatch(/\b(19|20)\d\d\b/);
    expect(exportMarkdown(approved, schema, "es").split("\n")[0]).toBe("# Informe de campo");
  });

  it("keeps a pipe in a worker name inside its table cell", () => {
    const { approved } = minimal({ "/workers/0/name": "Juan | peon" });
    expect(exportMarkdown(approved, schema, "en")).toContain("| Juan \\| peon | 8 |");
  });

  it("formats the date from the stored value, whatever the device time zone", () => {
    expect(formatDate("2026-03-14", "en")).toBe("March 14, 2026");
    expect(exportMarkdown(sample("en"), schema).split("\n")[0]).toBe("# Field report: March 14, 2026");
  });
});

describe("exportWhatsApp", () => {
  it("is a short plain text with the day's facts, in English", () => {
    expect(exportWhatsApp(sample("en"), schema)).toBe(EXPECTED_WHATSAPP_EN);
  });

  it("is in Spanish for a Spanish session and adds no Markdown characters", () => {
    const text = exportWhatsApp(sample("es"), schema);
    expect(text.split("\n")[0]).toBe("Informe de campo: 14 de marzo de 2026");
    expect(text).toContain("Clima: mezclado");
    expect(text).toContain("Total de horas: 14,5");
    expect(text).toContain("Cosecha: 40 kg de cacao");
    expect(text).not.toMatch(/[*_#[\]`|]/);
  });

  it("leaves out worker names and free-text notes", () => {
    const text = exportWhatsApp(sample("en"), schema);
    for (const left of ["Juan", "Maria", "Cosecha de la manana", "Sol por la manana", "Afecta unas diez"]) {
      expect(text).not.toContain(left);
    }
  });

  it("is only the title when nothing else was confirmed", () => {
    const { approved } = settle({
      values: {},
      skipped: [
        "/reportDate",
        "/plots/0/name",
        "/plots/0/work",
        "/weather/summary",
        "/workers/0/name",
        "/workers/0/hours",
      ],
    });
    expect(exportWhatsApp(approved, schema, "en")).toBe("Field report\n");
    expect(exportMarkdown(approved, schema, "en")).toBe("# Field report\n");
  });
});

describe("exportJson", () => {
  it("is the approved record, with reportDate first, and nothing else", () => {
    const session = sample();
    const json = exportJson(session, schema);
    expect(JSON.parse(json)).toEqual(buildRecord(session));
    expect(Object.keys(JSON.parse(json) as object)[0]).toBe("reportDate");
    expect(json.endsWith("\n")).toBe(true);
  });

  it("leaves a skipped field out", () => {
    const { approved } = minimal({}, ["/reportDate", "/plots/0/workNotes"]);
    const out = JSON.parse(exportJson(approved, schema)) as { plots: Record<string, unknown>[] };
    expect(out).not.toHaveProperty("reportDate");
    expect(out.plots[0]).not.toHaveProperty("workNotes");
  });
});

describe("file names and exportFiles", () => {
  it("carries the report date in the file name, per language and format", () => {
    expect(reportFileName("2026-03-14", "markdown", "es")).toBe("informe-finca-2026-03-14.md");
    expect(reportFileName("2026-03-14", "markdown", "en")).toBe("field-report-2026-03-14.md");
    expect(reportFileName("2026-03-14", "json", "en")).toBe("field-report-2026-03-14.json");
    expect(reportFileName("2026-03-14", "whatsapp", "es")).toBe("informe-finca-2026-03-14.txt");
  });

  it("uses only a real date in a file name", () => {
    expect(reportFileName(undefined, "markdown", "es")).toBe("informe-finca.md");
    expect(reportFileName("2026-02-30", "markdown", "es")).toBe("informe-finca.md");
    expect(reportFileName("../../etc/passwd", "json", "en")).toBe("field-report.json");
  });

  it("gives all three files from the same approved record", () => {
    const session = sample("es");
    const files = exportFiles(session, schema);
    expect(files.markdown.fileName).toBe("informe-finca-2026-03-14.md");
    expect(files.json.fileName).toBe("informe-finca-2026-03-14.json");
    expect(files.whatsapp.fileName).toBe("informe-finca-2026-03-14.txt");
    expect(files.markdown.content).toBe(exportMarkdown(session, schema));
    expect(files.json.content).toBe(exportJson(session, schema));
    expect(files.whatsapp.content).toBe(exportWhatsApp(session, schema));
    expect(files.json.mimeType).toBe("application/json");
    expect(files.markdown.mimeType).toBe("text/markdown");
    expect(files.whatsapp.mimeType).toBe("text/plain");
  });

  it("has no date in the names when the date was skipped", () => {
    const { approved } = minimal({}, ["/reportDate"]);
    expect(exportFiles(approved, schema, "es").markdown.fileName).toBe("informe-finca.md");
  });
});

describe("copy rules", () => {
  it("writes no em dash and no emoji, and never uses the banned word for cacao", () => {
    // The word is split so that no source scan for it matches this file.
    const banned = new RegExp(["cere", "monial"].join(""), "i");
    for (const language of ["es", "en"]) {
      const session = sample(language);
      const all = [
        exportJson(session, schema),
        exportMarkdown(session, schema),
        exportWhatsApp(session, schema),
      ].join("\n");
      expect(all).not.toContain("\u2014");
      expect(all).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(all).not.toMatch(banned);
    }
  });

  it("has the same label keys in both languages for what the exports print", () => {
    expect(Object.keys(LABELS.es).sort()).toEqual(Object.keys(LABELS.en).sort());
  });
});

// ---------------------------------------------------------------- refusing

describe("export guard", () => {
  it("refuses a complete session that the person has not approved", () => {
    const { pending } = minimal();
    for (const [name, run] of Object.entries(EXPORTERS)) {
      expect(codeOf(() => run(pending)), name).toBe("not-approved");
    }
  });

  it("refuses a session that is still being interviewed", () => {
    const session = createSession(schema, { language: "es" });
    for (const [name, run] of Object.entries(EXPORTERS)) {
      expect(codeOf(() => run(session)), name).toBe("not-approved");
    }
  });

  it("refuses after an edit through the skeleton, which drops the approval", () => {
    const edited = change(sample(), "/plots/0/harvest/0/amount", 41, SOURCE);
    expect(edited.approval).toBeUndefined();
    for (const [name, run] of Object.entries(EXPORTERS)) {
      expect(codeOf(() => run(edited)), name).toBe("not-approved");
    }
  });

  it("refuses when a stored value no longer matches the approved hash", () => {
    const approved = sample();
    const tampered: Session = {
      ...approved,
      fields: {
        ...approved.fields,
        "/plots/0/name": { status: "confirmed", value: "otro lote", source: SOURCE },
      },
    };
    expect(tampered.step).toBe("approved");
    for (const [name, run] of Object.entries(EXPORTERS)) {
      expect(codeOf(() => run(tampered)), name).toBe("changed-since-approval");
    }
  });

  it("refuses when approval is removed by hand, and when the stored hash is not the approved one", () => {
    const approved = sample();
    const { approval: _removed, ...withoutApproval } = approved;
    const forged: Session = { ...approved, approval: { hash: "0".repeat(64), at: APPROVED_AT } };
    for (const [name, run] of Object.entries(EXPORTERS)) {
      expect(codeOf(() => run(withoutApproval)), name).toBe("not-approved");
      expect(codeOf(() => run(forged)), name).toBe("changed-since-approval");
    }
  });

  it("refuses a session approved under another schema", () => {
    const other = loadSchema({
      ...(schema.schema as Record<string, unknown>),
      $id: "https://totophetbot.dev/schemas/other.json",
    });
    expect(codeOf(() => exportJson(sample(), other))).toBe("schema-mismatch");
    expect(codeOf(() => exportMarkdown(sample(), other))).toBe("schema-mismatch");
  });

  it("names a reason and field paths, never an answer", () => {
    const approved = sample();
    const tampered: Session = {
      ...approved,
      fields: {
        ...approved.fields,
        "/plots/0/name": { status: "confirmed", value: "otro lote", source: SOURCE },
      },
    };
    try {
      exportMarkdown(tampered, schema);
      expect.unreachable("the export should have been refused");
    } catch (error) {
      expect(error).toBeInstanceOf(ExportError);
      const text = JSON.stringify([(error as ExportError).message, (error as ExportError).fields]);
      for (const answer of ["otro lote", "lote del rio", "Juan", "monilia"]) expect(text).not.toContain(answer);
    }
  });
});

// ---------------------------------------------------------------- property tests

// For any approved session: the Markdown, the WhatsApp text and the JSON hold every confirmed
// field (the WhatsApp text, every field it is meant to carry) and no skipped or unasked field.
//
// Text values are unique tokens (`zq<kind><indexes>q`), so "does not appear" holds for a field
// whose value would otherwise be a common word. Numbers and labels are checked through the exact
// document that an independent oracle writes from the same plan.

type Status = "confirmed" | "skipped" | "empty";
type ValueOf<A> = A extends fc.Arbitrary<infer T> ? T : never;

const statusAny = fc.constantFrom<Status>("confirmed", "skipped", "empty");
// Fields the schema requires cannot stay empty at approval: they are confirmed or skipped.
const statusSet = fc.constantFrom<Status>("confirmed", "skipped");

const quarters = fc.integer({ min: 1, max: 800 }).map((n) => n / 4);
const halves = fc.integer({ min: 1, max: 28 }).map((n) => n / 2);

const harvestArb = fc.record({
  crop: statusSet,
  // Amount and unit go together: the schema asks for both or neither.
  pair: statusSet,
  amount: quarters,
  unit: fc.constantFrom(...UNITS),
});

const plotArb = fc.record({
  name: statusSet,
  work: statusSet,
  workNotes: statusAny,
  workSet: fc.subarray([...WORK_TYPES], { minLength: 1 }),
  harvest: fc.array(harvestArb, { maxLength: 2 }),
});

const pestArb = fc.record({
  plot: statusAny,
  kind: statusSet,
  name: statusSet,
  severity: statusSet,
  notes: statusAny,
  kindValue: fc.constantFrom(...PEST_KINDS),
  severityValue: fc.constantFrom(...SEVERITIES),
});

const workerArb = fc.record({ name: statusSet, hours: statusSet, hoursValue: halves });

const inputArb = fc.record({
  name: statusSet,
  pair: statusAny,
  plot: statusAny,
  amount: quarters,
  unit: fc.constantFrom(...UNITS),
});

const listArb = fc.record({ status: statusAny, length: fc.integer({ min: 1, max: 3 }) });

const pad = (n: number): string => String(n).padStart(2, "0");

const planArb = fc.record({
  language: fc.constantFrom<Lang>("es", "en"),
  date: fc.record({
    status: statusSet,
    year: fc.integer({ min: 2020, max: 2026 }),
    month: fc.integer({ min: 1, max: 12 }),
    day: fc.integer({ min: 1, max: 28 }),
  }),
  plots: fc.array(plotArb, { minLength: 1, maxLength: 3 }),
  pests: fc.array(pestArb, { maxLength: 2 }),
  weather: fc.record({ summary: statusSet, notes: statusAny, value: fc.constantFrom(...WEATHER_SUMMARIES) }),
  workers: fc.array(workerArb, { minLength: 1, maxLength: 3 }),
  inputs: fc.array(inputArb, { maxLength: 2 }),
  problems: listArb,
  nextActions: listArb,
});
type Plan = ValueOf<typeof planArb>;

const isC = (status: Status): boolean => status === "confirmed";
const defined = <T>(value: T | undefined): value is T => value !== undefined;

const token = (kind: string, ...indexes: number[]): string => `zq${kind}${indexes.join("x")}q`;

interface TokenInfo {
  token: string;
  kind: string;
  confirmed: boolean;
}

/** Token kinds the WhatsApp text leaves out on purpose: free-text notes and worker names. */
const WHATSAPP_LEAVES_OUT = new Set(["plotnotes", "weathernotes", "pestnotes", "workername"]);

interface Built {
  plan: Plan;
  lang: Lang;
  settled: Settled;
  tokens: TokenInfo[];
}

function build(plan: Plan): Built {
  const values: Record<FieldPath, unknown> = {};
  const skipped: FieldPath[] = [];
  const tokens: TokenInfo[] = [];
  const counts: Record<FieldPath, number> = {
    "/plots": plan.plots.length,
    "/pests": Math.max(1, plan.pests.length),
    "/workers": plan.workers.length,
    "/inputs": Math.max(1, plan.inputs.length),
  };

  const put = (path: FieldPath, status: Status, value: unknown): void => {
    if (status === "confirmed") values[path] = value;
    else if (status === "skipped") skipped.push(path);
  };
  const putText = (path: FieldPath, status: Status, kind: string, ...indexes: number[]): void => {
    const text = token(kind, ...indexes);
    tokens.push({ token: text, kind, confirmed: isC(status) });
    put(path, status, text);
  };
  const putList = (path: FieldPath, list: Plan["problems"], kind: string): void => {
    const items = Array.from({ length: list.length }, (_, k) => token(kind, k));
    for (const item of items) tokens.push({ token: item, kind, confirmed: isC(list.status) });
    put(path, list.status, items);
  };

  const { date } = plan;
  put("/reportDate", date.status, `${date.year}-${pad(date.month)}-${pad(date.day)}`);

  plan.plots.forEach((plot, i) => {
    counts[`/plots/${i}/harvest`] = Math.max(1, plot.harvest.length);
    putText(`/plots/${i}/name`, plot.name, "plotname", i);
    put(`/plots/${i}/work`, plot.work, plot.workSet);
    putText(`/plots/${i}/workNotes`, plot.workNotes, "plotnotes", i);
    plot.harvest.forEach((h, j) => {
      const base = `/plots/${i}/harvest/${j}`;
      putText(`${base}/crop`, h.crop, "crop", i, j);
      put(`${base}/amount`, h.pair, h.amount);
      put(`${base}/unit`, h.pair, h.unit);
    });
  });

  plan.pests.forEach((pest, k) => {
    putText(`/pests/${k}/plot`, pest.plot, "pestplot", k);
    put(`/pests/${k}/kind`, pest.kind, pest.kindValue);
    putText(`/pests/${k}/name`, pest.name, "pestname", k);
    put(`/pests/${k}/severity`, pest.severity, pest.severityValue);
    putText(`/pests/${k}/notes`, pest.notes, "pestnotes", k);
  });

  put("/weather/summary", plan.weather.summary, plan.weather.value);
  putText("/weather/notes", plan.weather.notes, "weathernotes");

  plan.workers.forEach((worker, k) => {
    putText(`/workers/${k}/name`, worker.name, "workername", k);
    put(`/workers/${k}/hours`, worker.hours, worker.hoursValue);
  });

  plan.inputs.forEach((input, k) => {
    putText(`/inputs/${k}/name`, input.name, "inputname", k);
    put(`/inputs/${k}/amount`, input.pair, input.amount);
    put(`/inputs/${k}/unit`, input.pair, input.unit);
    putText(`/inputs/${k}/plot`, input.plot, "inputplot", k);
  });

  putList("/problems", plan.problems, "problem");
  putList("/nextActions", plan.nextActions, "next");

  return { plan, lang: plan.language, settled: settle({ language: plan.language, counts, values, skipped }), tokens };
}

// ---- the oracle: what the exports must say for a plan, written without the app's templates

const OF: Record<Lang, string> = { es: "de", en: "of" };
const TITLE: Record<Lang, string> = { es: "Informe de campo", en: "Field report" };
const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

interface Expected {
  markdown: string;
  whatsapp: string;
  /** Number of confirmed hour values, and the sum shown, if any. */
  totalHours: string | undefined;
  hasDate: boolean;
}

function oracle(plan: Plan, lang: Lang): Expected {
  const l = LABELS[lang];
  const hasDate = isC(plan.date.status);
  const title = hasDate
    ? l.reportTitle(formatDate(`${plan.date.year}-${pad(plan.date.month)}-${pad(plan.date.day)}`, lang))
    : TITLE[lang];

  const weatherLabel = isC(plan.weather.summary) ? l.weather[plan.weather.value] : undefined;
  const weatherNotes = isC(plan.weather.notes) ? token("weathernotes") : undefined;

  // Plots, in the order given. A plot with nothing confirmed is left out and does not take a number.
  const harvestText = (h: Plan["plots"][number]["harvest"][number], i: number, j: number): string | undefined => {
    const amount = isC(h.pair) ? l.formatAmount(h.amount, h.unit) : undefined;
    const crop = isC(h.crop) ? token("crop", i, j) : undefined;
    if (amount !== undefined && crop !== undefined) return `${amount} ${OF[lang]} ${crop}`;
    return amount ?? crop;
  };
  const plots: { heading: string; work: string | undefined; notes: string | undefined; harvest: string[] }[] = [];
  plan.plots.forEach((plot, i) => {
    const harvest = plot.harvest.map((h, j) => harvestText(h, i, j)).filter(defined);
    if (!isC(plot.name) && !isC(plot.work) && !isC(plot.workNotes) && harvest.length === 0) return;
    plots.push({
      heading: isC(plot.name) ? token("plotname", i) : l.plotFallback(plots.length + 1),
      work: isC(plot.work) ? `${l.work}: ${plot.workSet.map((w) => l.workTypes[w]).join(", ")}` : undefined,
      notes: isC(plot.workNotes) ? `${l.notes}: ${token("plotnotes", i)}` : undefined,
      harvest: harvest.map((text) => `${l.harvest}: ${text}`),
    });
  });

  // Pests: the Markdown line has the notes, the WhatsApp line does not.
  const pests = plan.pests
    .map((pest, k) => {
      const kind = isC(pest.kind) ? l.pestKinds[pest.kindValue] : undefined;
      const name = isC(pest.name) ? token("pestname", k) : undefined;
      const who = name === undefined ? kind : kind === undefined ? name : `${name} (${kind})`;
      const where = isC(pest.plot) ? `${l.inPlot} ${token("pestplot", k)}` : undefined;
      const head = [who, where].filter(defined).join(" ");
      const severity = isC(pest.severity) ? `${l.severity}: ${l.severities[pest.severityValue]}` : undefined;
      const notes = isC(pest.notes) ? token("pestnotes", k) : undefined;
      return {
        markdown: [head === "" ? undefined : head, severity, notes].filter(defined).join(". "),
        whatsapp: [head === "" ? undefined : head, severity].filter(defined).join(". "),
      };
    });
  const pestMarkdown = pests.map((p) => p.markdown).filter((text) => text !== "");
  const pestWhatsApp = pests.map((p) => p.whatsapp).filter((text) => text !== "");

  const workers = plan.workers
    .filter((w) => isC(w.name) || isC(w.hours))
    .map((w) => `| ${isC(w.name) ? token("workername", plan.workers.indexOf(w)) : ""} | ${isC(w.hours) ? formatNumber(w.hoursValue, lang) : ""} |`);

  const inputs = plan.inputs
    .map((input, k) => {
      const name = isC(input.name) ? token("inputname", k) : undefined;
      const amount = isC(input.pair) ? l.formatAmount(input.amount, input.unit) : undefined;
      const where = isC(input.plot) ? `${l.inPlot} ${token("inputplot", k)}` : undefined;
      const rest = [amount, where].filter(defined).join(" ");
      if (name !== undefined && rest !== "") return `${name}: ${rest}`;
      return name ?? (rest === "" ? undefined : rest);
    })
    .filter(defined);

  const problems = isC(plan.problems.status)
    ? Array.from({ length: plan.problems.length }, (_, k) => token("problem", k))
    : [];
  const nextActions = isC(plan.nextActions.status)
    ? Array.from({ length: plan.nextActions.length }, (_, k) => token("next", k))
    : [];

  // Day totals: hours added up, and harvest amounts added up per crop and unit.
  const hours = plan.workers.filter((w) => isC(w.hours)).map((w) => w.hoursValue);
  const totalHours =
    hours.length === 0 ? undefined : formatNumber(Math.round(hours.reduce((a, b) => a + b, 0) * 100) / 100, lang);
  const groups = new Map<string, { crop: string | undefined; unit: (typeof UNITS)[number]; sum: number }>();
  plan.plots.forEach((plot, i) =>
    plot.harvest.forEach((h, j) => {
      if (!isC(h.pair)) return;
      const crop = isC(h.crop) ? token("crop", i, j) : undefined;
      const key = `${crop ?? ""}|${h.unit}`;
      const group = groups.get(key);
      if (group) group.sum += h.amount;
      else groups.set(key, { crop, unit: h.unit, sum: h.amount });
    }),
  );
  const harvestTotals = [...groups.values()].map(({ crop, unit, sum }) => {
    const amount = l.formatAmount(sum, unit);
    return `${l.harvest}: ${crop === undefined ? amount : `${amount} ${OF[lang]} ${crop}`}`;
  });
  const totals = [...(totalHours === undefined ? [] : [`${l.totalHours}: ${totalHours}`]), ...harvestTotals];

  // Markdown
  const md: string[] = [`# ${title}`, ""];
  const section = (heading: string, lines: string[]): void => {
    if (lines.length > 0) md.push(`## ${heading}`, "", ...lines, "");
  };
  const weatherLine = [weatherLabel === undefined ? undefined : capitalize(weatherLabel), weatherNotes]
    .filter(defined)
    .join(". ");
  section(l.weatherHeading, weatherLine === "" ? [] : [weatherLine]);
  section(
    l.plotsHeading,
    plots.flatMap((plot, n) => {
      const facts = [plot.work, plot.notes, ...plot.harvest].filter(defined);
      return [
        ...(n > 0 ? [""] : []),
        `### ${plot.heading}`,
        ...(facts.length > 0 ? ["", ...facts.map((fact) => `- ${fact}`)] : []),
      ];
    }),
  );
  section(l.pestsHeading, pestMarkdown.map((line) => `- ${line}`));
  section(l.workersHeading, workers.length === 0 ? [] : [`| ${l.person} | ${l.hours} |`, "|---|---|", ...workers]);
  section(l.inputsHeading, inputs.map((line) => `- ${line}`));
  section(l.problemsHeading, problems.map((line) => `- ${line}`));
  section(l.nextActionsHeading, nextActions.map((line) => `- ${line}`));
  section(l.dayTotalsHeading, totals.map((line) => `- ${line}`));

  // WhatsApp
  const blocks: string[][] = [[title]];
  if (weatherLabel !== undefined) blocks.push([`${l.weatherHeading}: ${weatherLabel}`]);
  for (const plot of plots) blocks.push([plot.heading, ...[plot.work, ...plot.harvest].filter(defined)]);
  if (pestWhatsApp.length > 0) blocks.push([l.pestsHeading, ...pestWhatsApp.map((line) => `- ${line}`)]);
  if (inputs.length > 0) blocks.push([l.inputsHeading, ...inputs.map((line) => `- ${line}`)]);
  if (totals.length > 0) blocks.push([l.dayTotalsHeading, ...totals]);
  if (problems.length > 0) blocks.push([l.problemsHeading, ...problems.map((line) => `- ${line}`)]);
  if (nextActions.length > 0) blocks.push([l.nextActionsHeading, ...nextActions.map((line) => `- ${line}`)]);

  return {
    markdown: md.join("\n").trimEnd() + "\n",
    whatsapp: blocks.map((block) => block.join("\n")).join("\n\n") + "\n",
    totalHours,
    hasDate,
  };
}

/** Confirmed tokens appear, the rest do not. `carried` says which kinds the export is meant to hold. */
function checkTokens(out: string, tokens: readonly TokenInfo[], carried: (info: TokenInfo) => boolean): void {
  for (const info of tokens) {
    if (info.confirmed && carried(info)) expect(out, `${info.token} should appear`).toContain(info.token);
    else expect(out, `${info.token} should not appear`).not.toContain(info.token);
  }
}

describe("exports, property", () => {
  it("every confirmed field appears in the Markdown and no skipped field does", () => {
    fc.assert(
      fc.property(planArb, (plan) => {
        const built = build(plan);
        const { approved } = built.settled;
        const md = exportMarkdown(approved, schema, built.lang);

        checkTokens(md, built.tokens, () => true);
        expect(md).toBe(oracle(plan, built.lang).markdown);
        expect(md.endsWith("\n")).toBe(true);
        expect(md).not.toContain("\u2014");
        // The title carries the date of the record, and only that.
        expect(md.split("\n")[0]).toContain(oracle(plan, built.lang).hasDate ? "20" : TITLE[built.lang]);
        if (!isC(plan.date.status)) expect(md).not.toMatch(/\b(19|20)\d\d\b/);
      }),
      { numRuns: 120 },
    );
  });

  it("the WhatsApp text has every field it carries, no skipped field and no Markdown characters", () => {
    fc.assert(
      fc.property(planArb, (plan) => {
        const built = build(plan);
        const text = exportWhatsApp(built.settled.approved, schema, built.lang);

        checkTokens(text, built.tokens, (info) => !WHATSAPP_LEAVES_OUT.has(info.kind));
        expect(text).toBe(oracle(plan, built.lang).whatsapp);
        expect(text).not.toMatch(/[*_#[\]`|]/);
        expect(text.endsWith("\n")).toBe(true);
        expect(text).not.toContain("\n\n\n");
      }),
      { numRuns: 120 },
    );
  });

  it("the JSON is the approved record, with every confirmed field and no skipped one", () => {
    fc.assert(
      fc.property(planArb, (plan) => {
        const built = build(plan);
        const { approved } = built.settled;
        const json = exportJson(approved, schema);

        checkTokens(json, built.tokens, () => true);
        expect(JSON.parse(json)).toEqual(buildRecord(approved));
        const keys = Object.keys(JSON.parse(json) as object);
        expect(keys[0] === "reportDate").toBe(isC(plan.date.status));
      }),
      { numRuns: 80 },
    );
  });

  it("the three files carry the report date in their names only when it was confirmed", () => {
    fc.assert(
      fc.property(planArb, (plan) => {
        const built = build(plan);
        const files = exportFiles(built.settled.approved, schema, built.lang);
        const date = `${plan.date.year}-${pad(plan.date.month)}-${pad(plan.date.day)}`;
        for (const file of Object.values(files)) {
          expect(file.fileName.includes(date)).toBe(isC(plan.date.status));
          expect(file.fileName).toMatch(/^[a-z-]+(-\d{4}-\d{2}-\d{2})?\.(md|json|txt)$/);
        }
        expect(files.markdown.content).toBe(exportMarkdown(built.settled.approved, schema, built.lang));
      }),
      { numRuns: 60 },
    );
  });

  it("export refuses if the record is not approved or changed after approval", () => {
    fc.assert(
      fc.property(planArb, (plan) => {
        const built = build(plan);
        const { approved, pending } = built.settled;
        const path = Object.keys(approved.fields)
          .sort()
          .find((p) => approved.fields[p]?.status === "confirmed");
        fc.pre(path !== undefined);
        const target = path as FieldPath;

        // Control: the approved session exports.
        for (const [name, run] of Object.entries(EXPORTERS)) {
          expect(codeOf(() => run(approved, built.lang)), name).toBeUndefined();
        }

        // Complete but never approved.
        for (const [name, run] of Object.entries(EXPORTERS)) {
          expect(codeOf(() => run(pending, built.lang)), name).toBe("not-approved");
        }

        // Edited through the skeleton after approval: the approval is gone.
        const edited = change(approved, target, "zzchanged", SOURCE);
        for (const [name, run] of Object.entries(EXPORTERS)) {
          expect(codeOf(() => run(edited, built.lang)), name).toBe("not-approved");
        }

        // Stored value changed behind the skeleton's back: the hash no longer matches.
        const tampered: Session = {
          ...approved,
          fields: { ...approved.fields, [target]: { status: "confirmed", value: "zzchanged", source: SOURCE } },
        };
        for (const [name, run] of Object.entries(EXPORTERS)) {
          expect(codeOf(() => run(tampered, built.lang)), name).toBe("changed-since-approval");
        }
      }),
      { numRuns: 40 },
    );
  });
});
