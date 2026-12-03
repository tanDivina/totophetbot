import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EXTRACTION_TEMPLATE_EN } from "../src/prompts/en.js";
import { EXTRACTION_TEMPLATE_ES } from "../src/prompts/es.js";

// The model once proposed amount as the JSON number 1 for "una taza de arroz". The schema types
// amount, unit and original_words as strings, so the skeleton rejected it. Both prompts must say
// that these three fields are strings and that servings is an integer.
const schema = JSON.parse(readFileSync(new URL("../schema.json", import.meta.url), "utf8")) as {
  properties: { recipe: { properties: Record<string, { type?: string; items?: { properties: Record<string, { type?: string }> } }> } };
};
const recipe = schema.properties.recipe.properties;
const ingredient = recipe.ingredients?.items?.properties ?? {};

describe("prompts match the schema types", () => {
  it("the schema types are what the prompts describe", () => {
    expect(ingredient.amount?.type).toBe("string");
    expect(ingredient.unit?.type).toBe("string");
    expect(ingredient.original_words?.type).toBe("string");
    expect(recipe.servings?.type).toBe("integer");
  });

  it("the English prompt says amount, unit and original_words are strings, never a number", () => {
    expect(EXTRACTION_TEMPLATE_EN).toContain("amount, unit and original_words are always JSON strings");
    expect(EXTRACTION_TEMPLATE_EN).toContain('amount "1" (with quotes)');
    expect(EXTRACTION_TEMPLATE_EN).toContain('unit "cup" or "taza"');
    expect(EXTRACTION_TEMPLATE_EN).toContain("never the number 1");
  });

  it("the Spanish prompt says amount, unit and original_words are strings, never a number", () => {
    expect(EXTRACTION_TEMPLATE_ES).toContain("amount, unit y original_words son siempre cadenas de texto JSON");
    expect(EXTRACTION_TEMPLATE_ES).toContain('amount "1" (con comillas)');
    expect(EXTRACTION_TEMPLATE_ES).toContain('unit "taza" o "cup"');
    expect(EXTRACTION_TEMPLATE_ES).toContain("nunca el número 1");
  });

  it("both prompts say servings is an integer", () => {
    expect(EXTRACTION_TEMPLATE_EN).toContain("servings is the one exception: it is an integer");
    expect(EXTRACTION_TEMPLATE_ES).toContain("servings es la única excepción: es un número entero");
  });

  it("both prompts keep their slots and use no em dash", () => {
    for (const template of [EXTRACTION_TEMPLATE_EN, EXTRACTION_TEMPLATE_ES]) {
      expect(template).toContain("{{language}}");
      expect(template).toContain("{{fields}}");
      expect(template).not.toContain("\u2014");
    }
  });
});
