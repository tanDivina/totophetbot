import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadSchema, pickText } from "@totophetbot/skeleton";

const raw: unknown = JSON.parse(
  readFileSync(new URL("../schema.json", import.meta.url), "utf8"),
);

// A fictional family and recipe. Not real people.
const complete = {
  recipe: {
    dishName: "Arroz con pollo",
    taughtBy: "Mi abuela Lucía",
    taughtWhen: "Cuando era niña",
    servings: 6,
    ingredients: [
      { name: "Arroz", amount: "1", unit: "taza", original_words: "un puñito" },
      { name: "Comino" },
    ],
    steps: ["Primero se fríe la cebolla", "Luego se agrega el arroz"],
    story: "Se hacía cada domingo.",
    madeWhen: "El almuerzo del domingo",
    tips: "Deje reposar el arroz diez minutos",
    photoCaption: "Almuerzo de domingo en la casa vieja",
  },
};

// Every optional field skipped: only the required fields remain.
const minimal = {
  recipe: {
    dishName: "Arroz con pollo",
    taughtBy: "Mi abuela Lucía",
    servings: 1,
    ingredients: [{ name: "Arroz" }],
    steps: ["Cocinar"],
  },
};

describe("abuela schema", () => {
  it("loads through the skeleton and returns at least one field", () => {
    const schema = loadSchema(raw);
    expect(schema.fields({ arrays: {} }).length).toBeGreaterThan(0);
  });

  it("accepts a complete record", () => {
    expect(loadSchema(raw).validate(complete)).toEqual({ ok: true });
  });

  it("accepts a minimal record with every optional field skipped", () => {
    expect(loadSchema(raw).validate(minimal)).toEqual({ ok: true });
  });

  it("has an English and a Spanish question on every leaf field", () => {
    const schema = loadSchema(raw);
    for (const field of schema.fields({ arrays: {} })) {
      const { question } = field.hint;
      expect(question, field.path).toBeDefined();
      expect(typeof pickText(question!, "en"), field.path).toBe("string");
      expect(typeof pickText(question!, "es"), field.path).toBe("string");
      expect(pickText(question!, "en"), field.path).not.toBe(pickText(question!, "es"));
    }
  });
});
