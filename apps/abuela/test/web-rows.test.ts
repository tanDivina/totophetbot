import { addItem, buildSummary, change, createSession, skip } from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import { displayBlock, displayValue, fieldKey, fieldName, FIELD_KEYS } from "../src/web/fields.js";
import { answeredRows, groupRows, ingredientName, progressOf, rowLabel, rowValue } from "../src/web/rows.js";
import { SOURCE, sampleSession, schema } from "./helpers/approved.js";

describe("answeredRows", () => {
  it("lists confirmed and skipped fields in ask order, and nothing else", () => {
    let session = createSession(schema, { language: "en" });
    session = change(session, "/recipe/taughtBy", "Abuela Lola", SOURCE);
    session = change(session, "/recipe/dishName", "Arroz con leche", SOURCE);
    session = skip(session, "/recipe/story");

    const rows = answeredRows(session, schema);
    expect(rows.map((r) => [r.path, r.status])).toEqual([
      ["/recipe/dishName", "confirmed"],
      ["/recipe/taughtBy", "confirmed"],
      ["/recipe/story", "skipped"],
    ]);
    expect(rows[0]).toMatchObject({ value: "Arroz con leche" });
    expect(Object.hasOwn(rows[2] ?? {}, "value")).toBe(false);
  });

  it("matches the skeleton summary rows for a settled session", () => {
    const session = sampleSession("en");
    const built = buildSummary(session, schema);
    if (!built.ok) throw new Error("expected a summary");
    expect(answeredRows(session, schema).map((r) => r.path)).toEqual(built.summary.rows.map((r) => r.path));
  });
});

describe("groupRows", () => {
  it("splits the dish, one group per ingredient in order, and the rest", () => {
    let session = createSession(schema, { language: "en" });
    session = addItem(session, schema, "/recipe/ingredients");
    session = change(session, "/recipe/ingredients/1/name", "sal", SOURCE);
    session = change(session, "/recipe/ingredients/0/name", "canela", SOURCE);
    session = change(session, "/recipe/story", "Every Sunday.", SOURCE);
    session = change(session, "/recipe/dishName", "Arroz con leche", SOURCE);

    const grouped = groupRows(answeredRows(session, schema));
    expect(grouped.dish.map((r) => r.path)).toEqual(["/recipe/dishName"]);
    expect(grouped.ingredients.map((g) => g.index)).toEqual([0, 1]);
    expect(ingredientName(grouped.ingredients[0]?.rows ?? [])).toBe("canela");
    expect(ingredientName(grouped.ingredients[1]?.rows ?? [])).toBe("sal");
    expect(grouped.more.map((r) => r.path)).toEqual(["/recipe/story"]);
  });

  it("keeps the person's own words in the ingredient group, next to the amount and unit", () => {
    const grouped = groupRows(answeredRows(sampleSession("es"), schema));
    const salt = grouped.ingredients[1]?.rows ?? [];
    expect(salt.map((r) => r.path)).toContain("/recipe/ingredients/1/original_words");
    expect(rowValue(salt.find((r) => r.path.endsWith("/original_words")) ?? { path: "", status: "skipped" })).toBe(
      "un puñito",
    );
  });

  it("has no ingredient group when no ingredient field is answered", () => {
    const session = change(createSession(schema, { language: "en" }), "/recipe/dishName", "X", SOURCE);
    expect(groupRows(answeredRows(session, schema)).ingredients).toEqual([]);
  });

  it("gives no ingredient name when the name is skipped or missing", () => {
    expect(ingredientName([])).toBeUndefined();
    expect(ingredientName([{ path: "/recipe/ingredients/0/name", status: "skipped" }])).toBeUndefined();
    expect(
      ingredientName([{ path: "/recipe/ingredients/0/name", status: "confirmed", value: "  two   words " }]),
    ).toBe("two words");
  });
});

describe("labels and values in the session language", () => {
  it("names every schema field in English and Spanish", () => {
    const keys = new Set(schema.fields(createSession(schema, { language: "en" })).map((f) => fieldKey(f.path)));
    expect([...keys].sort()).toEqual([...FIELD_KEYS].sort());
    for (const key of keys) {
      expect(fieldName(`/${key}`, "en").trim(), key).not.toBe("");
      expect(fieldName(`/${key}`, "es").trim(), key).not.toBe("");
    }
    // Some names differ between the languages, so the Spanish table is not a copy of the English one.
    expect(fieldName("/recipe/dishName", "es")).not.toBe(fieldName("/recipe/dishName", "en"));
  });

  it("labels a row in the session language", () => {
    expect(rowLabel("/recipe/ingredients/0/original_words", "en")).toBe("Your own words for the amount");
    expect(rowLabel("/recipe/ingredients/3/amount", "es")).toBe("Cantidad");
  });

  it("shows stored values as one line, and the steps as a numbered list", () => {
    expect(displayValue(6)).toBe("6");
    expect(displayValue("  two\nlines ")).toBe("two lines");
    expect(displayValue(["a", "b"])).toBe("a, b");
    expect(displayBlock("/recipe/steps", ["Wash the rice.", "Add milk."])).toBe("1. Wash the rice.\n2. Add milk.");
    expect(displayBlock("/recipe/story", "She cooked it.")).toBe("She cooked it.");
  });

  it("does not translate or change the person's own words", () => {
    expect(displayValue("un puñito")).toBe("un puñito");
    expect(rowValue({ path: "/recipe/ingredients/1/original_words", status: "confirmed", value: "un puñito" })).toBe(
      "un puñito",
    );
  });

  it("has no text for a skipped row", () => {
    expect(rowValue({ path: "/recipe/story", status: "skipped" })).toBeUndefined();
  });
});

describe("progressOf", () => {
  it("counts settled required fields out of all required fields known so far", () => {
    let session = createSession(schema, { language: "en" });
    const empty = progressOf(session, schema);
    expect(empty.done).toBe(0);
    expect(empty.total).toBe(schema.fields(session).filter((f) => f.required).length);

    session = change(session, "/recipe/dishName", "Arroz con leche", SOURCE);
    session = skip(session, "/recipe/taughtBy");
    // An optional field does not count.
    session = change(session, "/recipe/tips", "Stir", SOURCE);
    expect(progressOf(session, schema)).toEqual({ done: 2, total: empty.total });
  });

  it("grows when an ingredient is added", () => {
    const session = createSession(schema, { language: "en" });
    const one = progressOf(session, schema).total;
    const two = progressOf(addItem(session, schema, "/recipe/ingredients"), schema).total;
    expect(two).toBeGreaterThan(one);
  });

  it("is complete for an approved session", () => {
    const { done, total } = progressOf(sampleSession("en"), schema);
    expect(done).toBe(total);
  });
});
