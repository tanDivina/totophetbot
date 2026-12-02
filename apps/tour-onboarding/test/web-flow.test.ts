import {
  addItem,
  answer,
  approveSession,
  change,
  checkRecord,
  createSession,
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
import { OPERATOR_VALUES, SOURCE, fullTourValues, schema } from "./helpers/approved.js";

const ALL: Record<FieldPath, unknown> = { ...OPERATOR_VALUES, ...fullTourValues(0) };

/** Confirm every required field and leave the optional ones empty. Checked, so the step is "approval". */
function requiredOnly(language = "en", values: Record<FieldPath, unknown> = ALL): Session {
  let session = createSession(schema, { language });
  for (const info of schema.fields(session)) {
    if (info.required && Object.hasOwn(values, info.path)) session = change(session, info.path, values[info.path], SOURCE);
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
    expect(en.questions[0]?.path).toBe("/operator/businessName");

    const es = resolvePrompt(checkRecord(createSession(schema, { language: "es" }), schema), schema, EMPTY_FLOW);
    if (es.kind !== "ask") throw new Error("expected questions");
    expect(es.questions[0]?.path).toBe("/operator/businessName");
    expect(es.questions[0]?.text).not.toBe(en.questions[0]?.text);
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
    if (second.kind !== "optional") throw new Error("expected the remaining optional questions");
    expect(second.questions.length).toBe(optional.length - OPTIONAL_BATCH);
    const shown = new Set([...first.questions, ...second.questions].map((q) => q.path));
    expect(shown.size).toBe(optional.length);
  });

  it("then asks whether there is another tour, and again after a tour is added", () => {
    const session = requiredOnly();
    const all = settleAsked(EMPTY_FLOW, optionalPaths(session));
    const another = resolvePrompt(session, schema, all);
    expect(another).toEqual({ kind: "another", arrayPath: "/tours", key: "/tours:1" });

    // "No" is remembered for this number of tours.
    const declined = declineArray(all, arrayKey(session, "/tours"));
    expect(resolvePrompt(session, schema, declined).kind).toBe("review");

    // Adding a tour asks that tour's required questions first, then asks again at the new count.
    const two = checkRecord(addItem(session, schema, "/tours"), schema);
    const afterAdd = resolvePrompt(two, schema, declined);
    expect(afterAdd.kind).toBe("ask");
    if (afterAdd.kind === "ask") expect(afterAdd.questions[0]?.path).toMatch(/^\/tours\/1\//);
    expect(arrayKey(two, "/tours")).toBe("/tours:2");
  });

  it("shows the review, built from the skeleton summary, when everything is settled", () => {
    const session = requiredOnly();
    const flow: Flow = declineArray(settleAsked(EMPTY_FLOW, optionalPaths(session)), "/tours:1");
    const prompt = resolvePrompt(session, schema, flow);
    expect(prompt.kind).toBe("review");
    if (prompt.kind !== "review") return;
    expect(prompt.summary.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(prompt.summary.rows.map((r) => r.path)).toContain("/operator/businessName");
  });

  it("goes straight to the review for an approved session", () => {
    const approved = approveSession(requiredOnly(), schema);
    expect(approved.step).toBe("approved");
    expect(resolvePrompt(approved, schema, EMPTY_FLOW).kind).toBe("review");
  });

  it("puts a conflict first, as a question of kind resolve-conflict", () => {
    let session = requiredOnly();
    session = answer(session, "/tours/0/maxGroup", 10, { kind: "reply", turn: 3, quote: "we can take 10" });
    expect(session.fields["/tours/0/maxGroup"]?.status).toBe("conflict");
    const prompt = resolvePrompt(checkRecord(session, schema), schema, EMPTY_FLOW);
    expect(prompt.kind).toBe("ask");
    if (prompt.kind !== "ask") return;
    expect(prompt.questions[0]).toMatchObject({ path: "/tours/0/maxGroup", kind: "resolve-conflict" });
  });

  it("asks a field again after Change, even when it is optional", () => {
    let session = change(requiredOnly(), "/tours/0/fitnessNotes", "Easy walk", SOURCE);
    session = checkRecord(session, schema);
    const settled = settleAsked(EMPTY_FLOW, optionalPaths(session));
    const declined = declineArray(settled, "/tours:1");
    expect(resolvePrompt(session, schema, declined).kind).toBe("review");

    const reopened = checkRecord(reopen(session, "/tours/0/fitnessNotes"), schema);
    const flow = forceField(declined, "/tours/0/fitnessNotes");
    const prompt = resolvePrompt(reopened, schema, flow);
    expect(prompt.kind).toBe("ask");
    if (prompt.kind === "ask") expect(prompt.questions.map((q) => q.path)).toEqual(["/tours/0/fitnessNotes"]);

    // Once it is asked, it is not forced again.
    const done = settleAsked(flow, ["/tours/0/fitnessNotes"]);
    expect(done.forced).toEqual([]);
    expect(resolvePrompt(reopened, schema, done).kind).toBe("review");
  });
});

describe("flow bookkeeping", () => {
  it("settleAsked adds to optionalAsked, drops from forced, and keeps lists sorted and unique", () => {
    const flow = settleAsked(
      { optionalAsked: ["/b"], declined: ["/tours:1"], forced: ["/a", "/c"] },
      ["/c", "/b", "/d"],
    );
    expect(flow).toEqual({ optionalAsked: ["/b", "/c", "/d"], declined: ["/tours:1"], forced: ["/a"] });
  });

  it("does not change its input", () => {
    const flow: Flow = { optionalAsked: ["/x"], declined: [], forced: ["/y"] };
    const copy = structuredClone(flow);
    settleAsked(flow, ["/y"]);
    forceField(flow, "/z");
    declineArray(flow, "/tours:1");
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
