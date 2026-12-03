import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { change } from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import { exportCard } from "../src/export/card.js";
import { ExportError, approvedRecord } from "../src/export/guard.js";
import { exportJson } from "../src/export/json.js";
import { LABELS } from "../src/labels.js";
import { SOURCE, approvedSession, sampleSession, schema } from "./helpers/approved.js";

const EM_DASH = "\u2014";

describe("exportCard", () => {
  it("writes filled fields in the session language", () => {
    const card = exportCard(sampleSession("en"), schema);
    const l = LABELS.en;
    expect(card).toContain("# Arroz con leche de la Abuela Lola");
    expect(card).toContain(`${l.taughtBy}: Abuela Lola`);
    expect(card).toContain(`${l.taughtWhen}: in the nineties`);
    expect(card).toContain(`## ${l.ingredients}`);
    expect(card).toContain(`## ${l.steps}`);
    expect(card).toContain("1. Wash the rice.");
    expect(card).toContain("3. Add milk slowly.");
    expect(card).toContain(`${l.servings}: 6`);
    expect(card).toContain(`## ${l.story}\nShe made it every Sunday after church.`);
    expect(card).toContain(`${l.madeWhen}: Sundays`);
    expect(card).toContain(`## ${l.tips}\nStir all the time.`);
    expect(card).toContain(`${l.photoCaption}: Lola at the stove`);
  });

  it("uses Spanish headings for a Spanish session", () => {
    const card = exportCard(sampleSession("es"), schema);
    expect(card).toContain(`## ${LABELS.es.ingredients}`);
    expect(card).toContain(`## ${LABELS.es.steps}`);
    expect(card).not.toContain(`## ${LABELS.en.ingredients}`);
  });

  it("shows original words and confirmed amount on one line when they differ", () => {
    const card = exportCard(sampleSession(), schema);
    expect(card).toContain("- canela: una ramita (1 rama)");
    expect(card).toContain("- sal: un puñito");
    // Same words as amount and unit: shown once.
    expect(card).toContain("- arroz: 1 cup\n");
  });

  it("omits skipped fields together with their headings", () => {
    const session = approvedSession({
      values: {
        "/recipe/dishName": "Flan",
        "/recipe/servings": 4,
        "/recipe/ingredients/0/name": "sal",
        "/recipe/steps": ["Mix."],
      },
      skipped: ["/recipe/taughtBy", "/recipe/story", "/recipe/tips"],
    });
    const card = exportCard(session, schema);
    const l = LABELS.en;
    expect(card).toContain("# Flan");
    for (const label of [l.taughtBy, l.taughtWhen, l.story, l.tips, l.madeWhen, l.photoCaption]) {
      expect(card).not.toContain(label);
    }
  });

  it("omits whitespace-only fields together with their headings", () => {
    const session = approvedSession({
      values: {
        "/recipe/dishName": "Flan",
        "/recipe/taughtBy": "   ",
        "/recipe/servings": 4,
        "/recipe/ingredients/0/name": "sal",
        "/recipe/steps": ["Mix."],
        "/recipe/story": " \n\t ",
        "/recipe/tips": "  ",
      },
    });
    const card = exportCard(session, schema);
    expect(card).not.toContain(LABELS.en.taughtBy);
    expect(card).not.toContain(LABELS.en.story);
    expect(card).not.toContain(LABELS.en.tips);
  });

  it("writes no em dash in rendered output or in the card source", () => {
    for (const lang of ["en", "es"]) expect(exportCard(sampleSession(lang), schema)).not.toContain(EM_DASH);
    for (const table of Object.values(LABELS)) {
      for (const value of Object.values(table)) expect(value).not.toContain(EM_DASH);
    }
    const dir = fileURLToPath(new URL("../src/export/", import.meta.url));
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".ts"))) {
      expect(readFileSync(join(dir, f), "utf8"), f).not.toContain(EM_DASH);
    }
  });
});

describe("export guard", () => {
  const exporters: [string, (s: ReturnType<typeof sampleSession>) => unknown][] = [
    ["card", (s) => exportCard(s, schema)],
    ["json", (s) => exportJson(s, schema)],
  ];

  for (const [name, run] of exporters) {
    it(`${name}: refuses a session changed after approval and leaves it unchanged`, () => {
      const edited = change(sampleSession(), "/recipe/servings", 8, SOURCE);
      expect(edited.step).toBe("interviewing");
      const before = JSON.stringify(edited);
      expect(() => run(edited)).toThrowError(ExportError);
      expect(JSON.stringify(edited)).toBe(before);
    });

    it(`${name}: refuses a value changed behind the approval`, () => {
      const approved = sampleSession();
      const tampered = {
        ...approved,
        fields: {
          ...approved.fields,
          "/recipe/servings": { status: "confirmed" as const, value: 8, source: SOURCE },
        },
      };
      expect(tampered.step).toBe("approved");
      expect(() => run(tampered)).toThrowError(ExportError);
      try {
        run(tampered);
      } catch (error) {
        expect((error as ExportError).code).toBe("changed-since-approval");
      }
    });

    it(`${name}: refuses a session that was never approved`, () => {
      const open = { ...sampleSession(), step: "interviewing" as const };
      delete (open as { approval?: unknown }).approval;
      expect(() => run(open)).toThrowError(ExportError);
      try {
        run(open);
      } catch (error) {
        expect((error as ExportError).code).toBe("not-approved");
      }
    });
  }

  it("names the problem, never a value, in the error message", () => {
    const edited = change(sampleSession(), "/recipe/dishName", "Secret dish", SOURCE);
    let message = "";
    try {
      approvedRecord(edited, schema);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toBe("");
    expect(message).not.toContain("Secret dish");
  });
});
