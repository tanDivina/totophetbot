import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  ExportError,
  answer,
  approveSession,
  change,
  checkRecord,
  createSession,
  type Session,
  type Source,
} from "@totophetbot/skeleton";
import {
  DEVPOST_SECTION_ORDER,
  buildSections,
  toDevpostJson,
  toDevpostMarkdown,
} from "../src/export/index.js";
import { devpostSchema } from "./helpers/rules-fixture.js";

const schema = devpostSchema();
const SRC: Source = { kind: "reply", turn: 0, quote: "said by the person" };

const VALUES: Record<string, string> = {
  "/projectName": "Lantern Guide",
  "/tagline": "A guide for night hikers",
  "/inspiration": "We got lost on a trail after dark",
  "/whatItDoes": "Shows safe trails at night",
  "/howBuilt": "A small TypeScript app",
  "/challenges": "Keeping the maps small",
  "/accomplishments": "It works offline",
  "/learned": "Plain words help",
  "/whatsNext": "More trails",
  "/repoUrl": "https://github.com/example/lantern-guide",
  "/license": "MIT",
  "/category": "Skeleton Crew",
};

function withAnswers(): Session {
  let s = createSession(schema, { language: "en" });
  for (const [path, value] of Object.entries(VALUES)) s = answer(s, path, value, SRC);
  s = answer(s, "/builtWith", ["TypeScript", "Next.js"], SRC);
  return s;
}

function approved(): Session {
  return approveSession(checkRecord(withAnswers(), schema), schema, "2026-12-01T00:00:00.000Z");
}

const ORDER = DEVPOST_SECTION_ORDER.map((s) => s.field);

function isSubsequenceOfOrder(fields: string[]): boolean {
  let last = -1;
  for (const f of fields) {
    const i = ORDER.indexOf(f);
    if (i <= last) return false;
    last = i;
  }
  return true;
}

describe("devpost export", () => {
  it("writes Markdown sections in Devpost order", () => {
    const md = toDevpostMarkdown(approved(), schema);
    expect(md.startsWith("# Lantern Guide\n")).toBe(true);
    const headings = ["Tagline", "Inspiration", "What it does", "How we built it", "Built with"];
    const positions = headings.map((h) => md.indexOf(`## ${h}`));
    for (const p of positions) expect(p).toBeGreaterThan(-1);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(md).not.toContain("\u2014");
  });

  it("writes JSON sections in Devpost order", () => {
    const parsed = JSON.parse(toDevpostJson(approved(), schema)) as {
      hash: string;
      sections: { field: string }[];
    };
    const fields = parsed.sections.map((s) => s.field);
    expect(fields.length).toBeGreaterThan(5);
    expect(isSubsequenceOfOrder(fields)).toBe(true);
    expect(parsed.hash).toBeTruthy();
  });

  it("uses story text only for narrative fields", () => {
    const md = toDevpostMarkdown(approved(), schema, [
      { field: "inspiration", text: "A rewritten inspiration." },
      { field: "repoUrl", text: "https://made-up.example.net" },
    ]);
    expect(md).toContain("A rewritten inspiration.");
    expect(md).not.toContain("made-up.example.net");
  });

  it("refuses when the session is not approved", () => {
    for (const fn of [toDevpostMarkdown, toDevpostJson]) {
      let error: unknown;
      try {
        fn(withAnswers(), schema);
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(ExportError);
      expect((error as ExportError).code).toBe("not-approved");
    }
  });

  it("refuses when the record changed after approval", () => {
    const edited = change(approved(), "/tagline", "Something else", SRC);
    for (const fn of [toDevpostMarkdown, toDevpostJson]) {
      expect(() => fn(edited, schema)).toThrow(ExportError);
    }
  });

  it("keeps section order stable for any valid record", () => {
    const text = fc.string({ minLength: 1, maxLength: 20 }).filter((s) => s.trim() !== "");
    const fieldNames = fc.shuffledSubarray(ORDER, { minLength: 0, maxLength: ORDER.length });
    fc.assert(
      fc.property(fieldNames, text, (fields, value) => {
        const record: Record<string, unknown> = {};
        for (const f of fields) record[f] = value;
        const fieldsOut = buildSections(record).map((s) => s.field);
        expect(isSubsequenceOfOrder(fieldsOut)).toBe(true);
        expect(fieldsOut).toEqual(ORDER.filter((f) => f in record));
        // Same input, same output.
        expect(buildSections(record)).toEqual(buildSections({ ...record }));
      }),
      { numRuns: 100 },
    );
  });
});
