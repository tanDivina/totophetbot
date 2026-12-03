import {
  addItem,
  answer,
  approveSession,
  change,
  checkRecord,
  createSession,
  propose,
  reopen,
  type FieldPath,
  type Session,
} from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import {
  EMPTY_FLOW,
  OPTIONAL_BATCH,
  arrayKey,
  declineArray,
  forceField,
  normalizeFlow,
  resolvePrompt,
  settleAsked,
  type Flow,
} from "../src/web/flow.js";
import { SAMPLE_VALUES, SOURCE, schema } from "./helpers/approved.js";

const ING = "/recipe/ingredients";

/** Confirm every required field of a one-ingredient recipe and leave the optional ones empty. */
function requiredOnly(language = "en"): Session {
  let session = createSession(schema, { language });
  for (const info of schema.fields(session)) {
    if (info.required && Object.hasOwn(SAMPLE_VALUES, info.path)) {
      session = change(session, info.path, SAMPLE_VALUES[info.path], SOURCE);
    }
  }
  return checkRecord(session, schema);
}

const optionalPaths = (session: Session): FieldPath[] =>
  schema.fields(session).filter((f) => !f.required).map((f) => f.path);

describe("resolvePrompt", () => {
  it("starts with up to three planner questions, in the session language", () => {
    const en = resolvePrompt(checkRecord(createSession(schema, { language: "en" }), schema), schema, EMPTY_FLOW);
    expect(en.kind).toBe("ask");
    if (en.kind !== "ask") return;
    expect(en.questions.length).toBeGreaterThan(0);
    expect(en.questions.length).toBeLessThanOrEqual(3);
    expect(en.questions.map((q) => q.path)).toEqual(["/recipe/dishName", "/recipe/taughtBy", "/recipe/servings"]);
    expect(en.questions[0]?.text).toContain("What is the name of the dish?");

    const es = resolvePrompt(checkRecord(createSession(schema, { language: "es" }), schema), schema, EMPTY_FLOW);
    if (es.kind !== "ask") throw new Error("expected questions");
    expect(es.questions[0]?.path).toBe("/recipe/dishName");
    expect(es.questions[0]?.text).toContain("¿Cómo se llama el plato?");
  });

  it("asks the optional details next, three at a time, once each", () => {
    const session = requiredOnly();
    expect(session.step).toBe("approval");
    const optional = optionalPaths(session);
    expect(optional.length).toBeGreaterThan(OPTIONAL_BATCH);

    const first = resolvePrompt(session, schema, EMPTY_FLOW);
    expect(first.kind).toBe("optional");
    if (first.kind !== "optional") return;
    expect(first.questions).toHaveLength(OPTIONAL_BATCH);
    for (const q of first.questions) {
      expect(optional).toContain(q.path);
      expect(q.kind).toBe("ask");
      expect(q.text.length).toBeGreaterThan(0);
    }

    const flow = settleAsked(EMPTY_FLOW, first.questions.map((q) => q.path));
    const second = resolvePrompt(session, schema, flow);
    if (second.kind !== "optional") throw new Error("expected more optional questions");
    const shown = new Set([...first.questions, ...second.questions].map((q) => q.path));
    expect(shown.size).toBe(first.questions.length + second.questions.length);
  });

  it("names the ingredient in a question about its amount", () => {
    const session = requiredOnly("en");
    const all = resolvePrompt(session, schema, EMPTY_FLOW);
    const byPath = new Map<string, string>();
    let flow: Flow = EMPTY_FLOW;
    let prompt = all;
    while (prompt.kind === "optional") {
      for (const q of prompt.questions) byPath.set(q.path, q.text);
      flow = settleAsked(flow, prompt.questions.map((q) => q.path));
      prompt = resolvePrompt(session, schema, flow);
    }
    expect(byPath.get("/recipe/ingredients/0/amount")).toMatch(/^Ingredient 1 \(canela\): /);
    expect(byPath.get("/recipe/story")).not.toMatch(/^Ingredient/);
  });

  it("then asks whether there is another ingredient, and again after one is added", () => {
    const session = requiredOnly();
    const all = settleAsked(EMPTY_FLOW, optionalPaths(session));
    const another = resolvePrompt(session, schema, all);
    expect(another).toEqual({ kind: "another", arrayPath: ING, key: `${ING}:1` });

    // "No" is remembered for this number of ingredients.
    const declined = declineArray(all, arrayKey(session, ING));
    expect(resolvePrompt(session, schema, declined).kind).toBe("review");

    // Adding one asks that ingredient's name first, naming it as ingredient 2, then asks again.
    const two = checkRecord(addItem(session, schema, ING), schema);
    const afterAdd = resolvePrompt(two, schema, declined);
    expect(afterAdd.kind).toBe("ask");
    if (afterAdd.kind === "ask") {
      expect(afterAdd.questions[0]?.path).toBe("/recipe/ingredients/1/name");
      expect(afterAdd.questions[0]?.text).toMatch(/^Ingredient 2: /);
    }
    expect(arrayKey(two, ING)).toBe(`${ING}:2`);
  });

  it("shows the review, built from the skeleton summary, when everything is settled", () => {
    const session = requiredOnly();
    const flow: Flow = declineArray(settleAsked(EMPTY_FLOW, optionalPaths(session)), `${ING}:1`);
    const prompt = resolvePrompt(session, schema, flow);
    expect(prompt.kind).toBe("review");
    if (prompt.kind !== "review") return;
    expect(prompt.summary.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(prompt.summary.rows.map((r) => r.path)).toContain("/recipe/dishName");
  });

  it("goes straight to the review for an approved session", () => {
    const approved = approveSession(requiredOnly(), schema);
    expect(approved.step).toBe("approved");
    expect(resolvePrompt(approved, schema, EMPTY_FLOW).kind).toBe("review");
  });

  it("puts a conflict first, as a question of kind resolve-conflict", () => {
    let session = requiredOnly();
    session = answer(session, "/recipe/servings", 8, { kind: "reply", turn: 3, quote: "para ocho" });
    expect(session.fields["/recipe/servings"]?.status).toBe("conflict");
    const prompt = resolvePrompt(checkRecord(session, schema), schema, EMPTY_FLOW);
    expect(prompt.kind).toBe("ask");
    if (prompt.kind !== "ask") return;
    expect(prompt.questions[0]).toMatchObject({ path: "/recipe/servings", kind: "resolve-conflict" });
  });

  it("asks to confirm a proposed amount, as a question of kind confirm", () => {
    let session = requiredOnly();
    session = change(session, "/recipe/ingredients/0/original_words", "un puñito", SOURCE);
    session = propose(session, "/recipe/ingredients/0/amount", "2", { kind: "reply", turn: 1, quote: "un puñito" }, "inferred");
    const prompt = resolvePrompt(checkRecord(session, schema), schema, EMPTY_FLOW);
    expect(prompt.kind).toBe("ask");
    if (prompt.kind !== "ask") return;
    expect(prompt.questions[0]).toMatchObject({ path: "/recipe/ingredients/0/amount", kind: "confirm" });
    expect(prompt.questions[0]?.text).toContain('"un puñito"');
  });

  it("asks a field again after Change, even when it is optional", () => {
    let session = change(requiredOnly(), "/recipe/tips", "Stir all the time.", SOURCE);
    session = checkRecord(session, schema);
    const settled = settleAsked(EMPTY_FLOW, optionalPaths(session));
    const declined = declineArray(settled, `${ING}:1`);
    expect(resolvePrompt(session, schema, declined).kind).toBe("review");

    const reopened = checkRecord(reopen(session, "/recipe/tips"), schema);
    const flow = forceField(declined, "/recipe/tips");
    const prompt = resolvePrompt(reopened, schema, flow);
    expect(prompt.kind).toBe("ask");
    if (prompt.kind === "ask") expect(prompt.questions.map((q) => q.path)).toEqual(["/recipe/tips"]);

    // Once it is asked, it is not forced again.
    const done = settleAsked(flow, ["/recipe/tips"]);
    expect(done.forced).toEqual([]);
    expect(resolvePrompt(reopened, schema, done).kind).toBe("review");
  });
});

describe("flow bookkeeping", () => {
  it("settleAsked adds to optionalAsked, drops from forced, and keeps lists sorted and unique", () => {
    const flow = settleAsked(
      { optionalAsked: ["/b"], declined: [`${ING}:1`], forced: ["/a", "/c"] },
      ["/c", "/b", "/d"],
    );
    expect(flow).toEqual({ optionalAsked: ["/b", "/c", "/d"], declined: [`${ING}:1`], forced: ["/a"] });
  });

  it("does not change its input", () => {
    const flow: Flow = { optionalAsked: ["/x"], declined: [], forced: ["/y"] };
    const copy = structuredClone(flow);
    settleAsked(flow, ["/y"]);
    forceField(flow, "/z");
    declineArray(flow, `${ING}:1`);
    expect(flow).toEqual(copy);
  });

  it("normalizeFlow keeps good lists and replaces bad ones with empty lists", () => {
    expect(normalizeFlow({ optionalAsked: ["/b", "/a", "/a"], declined: ["k"], forced: ["/f"] })).toEqual({
      optionalAsked: ["/a", "/b"],
      declined: ["k"],
      forced: ["/f"],
    });
    expect(normalizeFlow(null)).toEqual(EMPTY_FLOW);
    expect(normalizeFlow("x")).toEqual(EMPTY_FLOW);
    expect(normalizeFlow({ optionalAsked: [1, 2], declined: {}, forced: undefined })).toEqual(EMPTY_FLOW);
  });
});
