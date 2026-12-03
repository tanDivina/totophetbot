import { buildRecord, checkRecord, ExportError } from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import { exportJson } from "../src/export/json.js";
import { approvedSession, sampleSession, schema } from "./helpers/approved.js";

describe("exportJson", () => {
  it("round-trips a sample record, including list order", () => {
    const session = sampleSession();
    const parsed = JSON.parse(exportJson(session, schema)) as unknown;
    expect(parsed).toEqual({
      recipe: {
        dishName: "Arroz con leche de la Abuela Lola",
        taughtBy: "Abuela Lola",
        taughtWhen: "in the nineties",
        servings: 6,
        ingredients: [
          { name: "canela", amount: "1", unit: "rama", original_words: "una ramita" },
          { name: "sal", original_words: "un puñito" },
          { name: "arroz", amount: "1", unit: "cup", original_words: "1 cup" },
        ],
        steps: ["Wash the rice.", "Simmer with the cinnamon.", "Add milk slowly."],
        story: "She made it every Sunday after church.",
        madeWhen: "Sundays",
        tips: "Stir all the time.",
        photoCaption: "Lola at the stove",
      },
    });
  });

  it("writes two-space indent and a trailing newline", () => {
    const out = exportJson(sampleSession(), schema);
    expect(out.endsWith("}\n")).toBe(true);
    expect(out.split("\n")[1]).toMatch(/^ {2}"recipe"/);
  });

  it("validates against the schema and adds no extra fields", () => {
    const session = sampleSession();
    const parsed = JSON.parse(exportJson(session, schema)) as Record<string, unknown>;
    expect(parsed).toEqual(buildRecord(session));
    expect(Object.keys(parsed)).toEqual(["recipe"]);
    const allowed = new Set([
      "dishName", "taughtBy", "taughtWhen", "servings", "ingredients", "steps",
      "story", "madeWhen", "tips", "photoCaption",
    ]);
    for (const key of Object.keys(parsed.recipe as object)) expect(allowed.has(key)).toBe(true);
    expect(checkRecord(session, schema).invalid).toEqual({});
  });

  it("keeps the ñ and leaves skipped fields out", () => {
    const session = approvedSession({
      values: {
        "/recipe/dishName": "Flan",
        "/recipe/servings": 4,
        "/recipe/ingredients/0/name": "sal",
        "/recipe/ingredients/0/original_words": "un puñito",
        "/recipe/steps": ["Mix."],
      },
      skipped: ["/recipe/taughtBy", "/recipe/story"],
    });
    const out = exportJson(session, schema);
    expect(out).toContain("un puñito");
    const recipe = (JSON.parse(out) as { recipe: Record<string, unknown> }).recipe;
    expect(recipe).not.toHaveProperty("story");
    expect(recipe).not.toHaveProperty("taughtBy");
  });

  it("refuses an unapproved session with ExportError", () => {
    const approved = sampleSession();
    const open = { ...approved, step: "interviewing" as const };
    delete (open as { approval?: unknown }).approval;
    expect(() => exportJson(open, schema)).toThrowError(ExportError);
  });
});
