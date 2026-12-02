import { readFileSync, readdirSync } from "node:fs";
import {
  ExportError,
  approveSession,
  buildRecord,
  change,
  loadSchema,
  type FieldPath,
  type Session,
} from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import { exportFiles } from "../src/export/index.js";
import { LABELS, languageOf } from "../src/labels.js";
import { buildSession, type SampleFile } from "../samples/build-session.js";

// The two fictional sample sessions in samples/. Each one is replayed with the skeleton's own
// transitions, approved, and exported. Nothing here calls a model or the network.

const schema = loadSchema(JSON.parse(readFileSync(new URL("../schema.json", import.meta.url), "utf8")) as unknown);

const samplesDir = new URL("../samples/", import.meta.url);
const sampleFiles = readdirSync(samplesDir)
  .filter((name) => name.endsWith(".sample.json"))
  .sort();

const loadSample = (file: string): SampleFile =>
  JSON.parse(readFileSync(new URL(file, samplesDir), "utf8")) as SampleFile;

const samples = sampleFiles.map((file) => ({ file, sample: loadSample(file) }));

/** Every text file in samples/, for the content checks at the end. */
const sampleTexts = readdirSync(samplesDir)
  .filter((name) => /\.(json|md|ts)$/.test(name))
  .sort()
  .map((name) => ({ name, text: readFileSync(new URL(name, samplesDir), "utf8") }));

const addDays = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const workerNames = (session: Session): string[] =>
  Object.entries(session.fields)
    .filter(([path]) => /^\/workers\/\d+\/name$/.test(path))
    .map(([, state]) => (state.status === "confirmed" ? String(state.value) : ""))
    .filter((name) => name !== "");

const FICTIONAL_WORKERS = ["Teodoro", "Rosalba", "Ismael"];

describe("the sample set", () => {
  it("has exactly two samples, one in Spanish and one in English", () => {
    expect(sampleFiles).toEqual(["dia-de-cosecha.sample.json", "rainy-day.sample.json"]);
    expect(samples.map(({ sample }) => sample.language).sort()).toEqual(["en", "es"]);
  });
});

describe.each(samples)("sample $file", ({ file, sample }) => {
  const built = buildSession(sample, schema);
  const answers = Object.entries(sample.answers);

  it("is named after its file and uses a supported language", () => {
    expect(`${sample.name}.sample.json`).toBe(file);
    expect(["es", "en"]).toContain(sample.language);
    expect(sample.summary.length).toBeGreaterThan(0);
  });

  it("asks one to three known fields per turn, and every reply has text", () => {
    expect(sample.turns.length).toBeGreaterThan(0);
    for (const turn of sample.turns) {
      expect(turn.asked.length).toBeGreaterThanOrEqual(1);
      expect(turn.asked.length).toBeLessThanOrEqual(3);
      expect(turn.reply.trim().length).toBeGreaterThan(0);
      for (const path of turn.asked) expect(Object.hasOwn(built.fields, path), path).toBe(true);
    }
    expect(built.turns).toHaveLength(sample.turns.length);
  });

  it("quotes exact words from the reply of the turn each answer came from", () => {
    for (const [path, answer] of answers) {
      const turn = sample.turns[answer.turn];
      expect(turn, `${path}: turn ${answer.turn}`).toBeDefined();
      expect(answer.quote.length, path).toBeGreaterThan(0);
      expect(turn?.reply.includes(answer.quote), `${path}: quote is not in the reply`).toBe(true);
    }
  });

  it("settles every field: confirmed with the sample value, or skipped, never both", () => {
    const skipped = new Set<FieldPath>(sample.skipped);
    expect(skipped.size).toBe(sample.skipped.length);
    for (const [path] of answers) expect(skipped.has(path), `${path} is answered and skipped`).toBe(false);

    for (const [path, state] of Object.entries(built.fields)) {
      const answer = sample.answers[path];
      if (answer !== undefined) {
        expect(state.status, path).toBe("confirmed");
        if (state.status === "confirmed") expect(state.value, path).toEqual(answer.value);
      } else {
        expect(skipped.has(path), `${path} is neither answered nor skipped`).toBe(true);
        expect(state.status, path).toBe("skipped");
      }
    }
  });

  it("reaches the approval step with nothing to fix", () => {
    expect(built.step).toBe("approval");
    expect(built.invalid).toEqual({});
    expect(built.approval).toBeUndefined();
  });

  it("has a real report date in the past, never after the interview day", () => {
    const answer = sample.answers["/reportDate"];
    const date = answer?.value;
    expect(typeof date).toBe("string");
    const day = date as string;
    expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10)).toBe(day);
    expect(new Date(`${day}T00:00:00Z`).getTime()).toBeLessThan(Date.now());
    expect(day <= sample.interviewDate).toBe(true);
    // A spoken "yesterday" is stored as a full date, one day before the interview.
    const spoken = (answer?.quote ?? "").toLowerCase();
    if (spoken === "yesterday" || spoken === "ayer") expect(day).toBe(addDays(sample.interviewDate, -1));
  });

  it("uses only the fictional worker names", () => {
    const names = workerNames(built);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(FICTIONAL_WORKERS, name).toContain(name);
  });

  describe("after approval", () => {
    const approved = approveSession(built, schema, sample.approvedAt);
    const lang = languageOf(sample.language);
    const files = exportFiles(approved, schema);
    const date = String(sample.answers["/reportDate"]?.value);

    it("stores a sha-256 hash and the approval time", () => {
      expect(approved.step).toBe("approved");
      expect(approved.approval?.hash).toMatch(/^[0-9a-f]{64}$/);
      expect(approved.approval?.at).toBe(sample.approvedAt);
    });

    it("writes the three files with the report date in the file name", () => {
      const base = LABELS[lang].fileBase;
      expect(files.json.fileName).toBe(`${base}-${date}.json`);
      expect(files.markdown.fileName).toBe(`${base}-${date}.md`);
      expect(files.whatsapp.fileName).toBe(`${base}-${date}.txt`);
    });

    it("exports JSON that is exactly the approved record", () => {
      expect(JSON.parse(files.json.content)).toEqual(buildRecord(built));
    });

    it("puts the plots and the workers in the Markdown report", () => {
      const markdown = files.markdown.content;
      expect(markdown.startsWith("# ")).toBe(true);
      const record = buildRecord(built) as { plots: { name: string }[] };
      for (const plot of record.plots) expect(markdown).toContain(plot.name);
      for (const name of workerNames(built)) expect(markdown).toContain(name);
    });

    it("keeps worker names out of the short WhatsApp text", () => {
      for (const name of workerNames(built)) expect(files.whatsapp.content).not.toContain(name);
    });

    it("refuses to export after an edit", () => {
      const edited = change(approved, "/workers/0/hours", 9, { kind: "reply", turn: 0, quote: "9" });
      expect(() => exportFiles(edited, schema)).toThrow(ExportError);
    });
  });
});

describe("sample content rules", () => {
  it("names no real farm or place, and never says ceremonial", () => {
    for (const { name, text } of sampleTexts) {
      expect(text, name).not.toMatch(/montezuma/i);
      expect(text, name).not.toMatch(/bocas/i);
      expect(text, name).not.toMatch(/ceremonial/i);
    }
  });

  it("has no em dashes and no emoji", () => {
    for (const { name, text } of sampleTexts) {
      expect(text.includes("\u2014"), name).toBe(false);
      expect(text, name).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it("writes the cacao product as 100% cacao paste", () => {
    const count = (text: string, pattern: RegExp): number => (text.match(pattern) ?? []).length;
    for (const { name, text } of sampleTexts) {
      expect(count(text, /cacao paste/gi), name).toBe(count(text, /100% cacao paste/gi));
      expect(count(text, /pasta de cacao/gi), name).toBe(count(text, /pasta de cacao 100%/gi));
    }
  });

  it("lists the fictional workers in the design notes", () => {
    const notes = sampleTexts.find(({ name }) => name === "finca-sample.design.md");
    expect(notes).toBeDefined();
    for (const worker of FICTIONAL_WORKERS) expect(notes?.text).toContain(worker);
  });
});
