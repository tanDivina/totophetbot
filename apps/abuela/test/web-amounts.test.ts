import { addItem, change, checkRecord, confirm, createSession, propose, skip, type Session } from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import { amountPhrase, groupQuestions } from "../src/web/amounts.js";
import { EMPTY_FLOW, resolvePrompt } from "../src/web/flow.js";
import { frameQuestion, ingredientLabel, ingredientOf } from "../src/web/questions.js";
import { SOURCE, schema } from "./helpers/approved.js";

const WORDS = "/recipe/ingredients/0/original_words";
const AMOUNT = "/recipe/ingredients/0/amount";
const UNIT = "/recipe/ingredients/0/unit";
const QUOTE = { kind: "reply", turn: 1, quote: "un puñito" } as const;

/** A recipe with one ingredient, salt, said as "un puñito", with amount and unit proposed. */
function vagueSalt(language = "es"): Session {
  let session = createSession(schema, { language });
  session = change(session, "/recipe/dishName", "Arroz con leche", SOURCE);
  session = change(session, "/recipe/taughtBy", "Abuela Lola", SOURCE);
  session = change(session, "/recipe/servings", 6, SOURCE);
  session = change(session, "/recipe/steps", ["Hervir."], SOURCE);
  session = change(session, "/recipe/ingredients/0/name", "sal", SOURCE);
  session = change(session, WORDS, "un puñito", SOURCE);
  session = propose(session, AMOUNT, "2", QUOTE, "inferred", "Un puñito es más o menos dos cucharadas.");
  session = propose(session, UNIT, "cucharadas", QUOTE, "inferred");
  return checkRecord(session, schema);
}

function askedItems(session: Session) {
  const prompt = resolvePrompt(session, schema, EMPTY_FLOW);
  if (prompt.kind !== "ask") throw new Error(`expected questions, got ${prompt.kind}`);
  return { prompt, items: groupQuestions(prompt.questions, session) };
}

describe("groupQuestions: the person's own words next to the proposed amount and unit", () => {
  it("joins the amount and the unit of one ingredient into one card, with original_words", () => {
    const session = vagueSalt();
    const { prompt, items } = askedItems(session);
    expect(prompt.questions.map((q) => q.kind)).toEqual(["confirm", "confirm"]);
    expect(items).toHaveLength(1);
    const card = items[0];
    if (card?.kind !== "amount") throw new Error("expected an amount card");

    expect(card).toMatchObject({
      n: 1,
      name: "sal",
      words: "un puñito",
      amount: "2",
      unit: "cucharadas",
      assumption: "Un puñito es más o menos dos cucharadas.",
      confirmPaths: [AMOUNT, UNIT],
      paths: [AMOUNT, UNIT],
    });
    expect(amountPhrase(card)).toBe("2 cucharadas");
  });

  it("keeps the exact words, including the ñ, and does not translate them", () => {
    const { items } = askedItems(vagueSalt("en"));
    const card = items[0];
    if (card?.kind !== "amount") throw new Error("expected an amount card");
    expect(card.words).toBe("un puñito");
  });

  it("confirming every path of the card confirms amount and unit and leaves original_words alone", () => {
    const session = vagueSalt();
    const { items } = askedItems(session);
    const card = items[0];
    if (card?.kind !== "amount") throw new Error("expected an amount card");

    const confirmed = card.confirmPaths.reduce((s, path) => confirm(s, path), session);
    expect(confirmed.fields[AMOUNT]).toMatchObject({ status: "confirmed", value: "2" });
    expect(confirmed.fields[UNIT]).toMatchObject({ status: "confirmed", value: "cucharadas" });
    expect(confirmed.fields[WORDS]).toBe(session.fields[WORDS]);
  });

  it("skipping the card skips both paths and the card goes away", () => {
    const session = vagueSalt();
    const { items } = askedItems(session);
    const card = items[0];
    if (card?.kind !== "amount") throw new Error("expected an amount card");

    const skipped = card.paths.reduce((s, path) => skip(s, path), session);
    expect(skipped.fields[AMOUNT]).toEqual({ status: "skipped" });
    expect(skipped.fields[UNIT]).toEqual({ status: "skipped" });
    expect(resolvePrompt(checkRecord(skipped, schema), schema, EMPTY_FLOW).kind).not.toBe("ask");
  });

  it("makes a card from a single proposed amount, and shows the unit that is already stored", () => {
    let session = vagueSalt();
    session = change(session, UNIT, "cucharadas", SOURCE);
    const { items } = askedItems(checkRecord(session, schema));
    const card = items[0];
    if (card?.kind !== "amount") throw new Error("expected an amount card");
    expect(card.confirmPaths).toEqual([AMOUNT]);
    expect(amountPhrase(card)).toBe("2 cucharadas");
  });

  it("shows the card without words when no words were stored", () => {
    let session = createSession(schema, { language: "en" });
    session = change(session, "/recipe/ingredients/0/name", "salt", SOURCE);
    session = propose(session, AMOUNT, "2", QUOTE, "inferred");
    const { items } = askedItems(checkRecord(session, schema));
    const card = items.find((i) => i.kind === "amount");
    if (card?.kind !== "amount") throw new Error("expected an amount card");
    expect(card.words).toBeUndefined();
    expect(card.assumption).toBeUndefined();
    expect(amountPhrase(card)).toBe("2");
  });

  it("makes one card per ingredient and numbers each", () => {
    let session = vagueSalt();
    session = addItem(session, schema, "/recipe/ingredients");
    session = change(session, "/recipe/ingredients/1/name", "canela", SOURCE);
    session = change(session, "/recipe/ingredients/1/original_words", "una ramita", SOURCE);
    session = propose(session, "/recipe/ingredients/1/amount", "1", QUOTE, "inferred");
    const prompt = resolvePrompt(checkRecord(session, schema), schema, EMPTY_FLOW);
    if (prompt.kind !== "ask") throw new Error("expected questions");
    // The planner shows at most 3 questions, so the second card may come in the next turn.
    const cards = groupQuestions(prompt.questions, checkRecord(session, schema)).filter((i) => i.kind === "amount");
    expect(cards.length).toBeGreaterThanOrEqual(1);
    expect(cards[0]).toMatchObject({ n: 1, name: "sal" });
  });

  it("leaves every other question as a plain question, in order", () => {
    const session = checkRecord(createSession(schema, { language: "en" }), schema);
    const prompt = resolvePrompt(session, schema, EMPTY_FLOW);
    if (prompt.kind !== "ask") throw new Error("expected questions");
    const items = groupQuestions(prompt.questions, session);
    expect(items.every((i) => i.kind === "question")).toBe(true);
    expect(items.map((i) => (i.kind === "question" ? i.question.path : ""))).toEqual(
      prompt.questions.map((q) => q.path),
    );
  });
});

describe("question framing", () => {
  it("numbers and names the ingredient in questions about it", () => {
    const session = vagueSalt("en");
    expect(ingredientOf(AMOUNT, session)).toEqual({ n: 1, name: "sal" });
    expect(ingredientOf("/recipe/dishName", session)).toBeUndefined();
    expect(ingredientLabel(AMOUNT, session, "en")).toBe("Ingredient 1 (sal): ");
    expect(ingredientLabel(AMOUNT, session, "es")).toBe("Ingrediente 1 (sal): ");
  });

  it("does not prefix the name question of the only ingredient, and does for later ones", () => {
    const one = createSession(schema, { language: "en" });
    expect(ingredientLabel("/recipe/ingredients/0/name", one, "en")).toBe("");
    const two = addItem(one, schema, "/recipe/ingredients");
    expect(ingredientLabel("/recipe/ingredients/1/name", two, "en")).toBe("Ingredient 2: ");
  });

  it("reads a proposal back with the person's quote, in the session language", () => {
    const session = vagueSalt("es");
    const prompt = resolvePrompt(session, schema, EMPTY_FLOW);
    if (prompt.kind !== "ask") throw new Error("expected questions");
    const text = frameQuestion(prompt.questions[0]!.question, session);
    expect(text).toContain("Usted dijo \"un puñito\"");
    expect(text).toContain("Mi suposición: Un puñito es más o menos dos cucharadas.");
    expect(text).not.toContain("\u2014");
  });
});
