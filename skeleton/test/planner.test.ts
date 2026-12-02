import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { next } from "../src/planner/index.js";
import { loadSchema } from "../src/schema/index.js";
import {
  answer,
  createSession,
  flagInvalid,
  propose,
  skip,
  type Session,
  type Source,
} from "../src/session/index.js";
import { tourSchema } from "./helpers/tour-schema.js";

const schema = loadSchema(tourSchema());
const src = (quote: string): Source => ({ kind: "reply", turn: 0, quote });
const fresh = (language = "en"): Session => createSession(schema, { language });
const REQUIRED = ["/name", "/tours/0/title", "/tours/0/minGroup", "/tours/0/maxGroup"];

function paths(plan: ReturnType<typeof next>): string[] {
  return plan.step === "ask" ? plan.questions.map((q) => q.path) : [];
}

function complete(): Session {
  let s = fresh();
  s = answer(s, "/name", "Casa del Sol", src("Casa del Sol"));
  s = answer(s, "/tours/0/title", "Sunrise hike", src("Sunrise hike"));
  s = answer(s, "/tours/0/minGroup", 2, src("2"));
  s = answer(s, "/tours/0/maxGroup", 8, src("8"));
  return s;
}

describe("planner batch size", () => {
  it("returns at most 3 questions by default", () => {
    expect(paths(next({ session: fresh(), schema }))).toHaveLength(3);
  });

  it("respects a smaller batch size", () => {
    expect(paths(next({ session: fresh(), schema, batchSize: 1 }))).toHaveLength(1);
    expect(paths(next({ session: fresh(), schema, batchSize: 2 }))).toHaveLength(2);
  });

  it("never goes above 3 or below 1", () => {
    expect(paths(next({ session: fresh(), schema, batchSize: 10 }))).toHaveLength(3);
    expect(paths(next({ session: fresh(), schema, batchSize: 0 }))).toHaveLength(1);
  });
});

describe("planner selection", () => {
  it("asks required fields only, in schema order", () => {
    const plan = next({ session: fresh(), schema, batchSize: 3 });
    expect(paths(plan)).toEqual(["/name", "/tours/0/title", "/tours/0/minGroup"]);
    const rest = next({ session: answer(fresh(), "/name", "A", src("A")), schema, batchSize: 3 });
    for (const p of paths(rest)) expect(REQUIRED).toContain(p);
  });

  it("gives hints and examples in the session language", () => {
    const en = next({ session: fresh("en"), schema, batchSize: 1 });
    const es = next({ session: fresh("es"), schema, batchSize: 1 });
    expect(en.step === "ask" && en.questions[0]?.hint).toBe("What is your business called?");
    expect(es.step === "ask" && es.questions[0]?.hint).toBe("¿Cómo se llama tu negocio?");
    expect(es.step === "ask" && es.questions[0]?.language).toBe("es");
  });

  it("defers skipped fields: they are never asked", () => {
    const s = skip(fresh(), "/name");
    const plan = next({ session: s, schema, batchSize: 3 });
    expect(paths(plan)).not.toContain("/name");
    expect(paths(plan)).toEqual(["/tours/0/title", "/tours/0/minGroup", "/tours/0/maxGroup"]);
  });

  it("asks a fix-invalid field again", () => {
    const s = flagInvalid(complete(), ["/tours/0/maxGroup"], "value");
    const plan = next({ session: s, schema });
    expect(plan.step === "ask" && plan.questions[0]).toMatchObject({
      path: "/tours/0/maxGroup",
      kind: "fix-invalid",
      invalidBy: "value",
    });
  });
});

describe("planner order", () => {
  it("puts conflicts first, then confirms, then new questions", () => {
    let s = fresh();
    s = answer(s, "/name", "Casa del Sol", src("Casa del Sol"));
    s = answer(s, "/name", "Casa Luna", src("Casa Luna"));
    s = propose(s, "/tours/0/title", "Hike", { kind: "document", turn: 0, quote: "Hike" }, "needs-confirmation");
    const plan = next({ session: s, schema, batchSize: 3 });
    expect(plan.step).toBe("ask");
    if (plan.step !== "ask") return;
    expect(plan.questions.map((q) => q.kind)).toEqual(["resolve-conflict", "confirm", "ask"]);
    expect(plan.questions[0]?.path).toBe("/name");
    expect(plan.questions[1]?.proposed).toMatchObject({ value: "Hike", reason: "needs-confirmation" });
  });
});

describe("planner completion", () => {
  it("returns approval when every required field is done", () => {
    expect(next({ session: complete(), schema })).toEqual({ step: "approval" });
  });

  it("treats skipped required fields as done", () => {
    let s = fresh();
    for (const p of REQUIRED) s = skip(s, p);
    expect(next({ session: s, schema })).toEqual({ step: "approval" });
  });

  it("does not ask optional fields", () => {
    expect(paths(next({ session: complete(), schema }))).toEqual([]);
  });
});

describe("planner properties", () => {
  it("never returns an already filled field", () => {
    const actions = fc.array(
      fc.record({
        path: fc.constantFrom(...REQUIRED, "/contactEmail", "/contactPhone"),
        op: fc.constantFrom("answer", "skip", "propose"),
      }),
      { maxLength: 12 },
    );
    fc.assert(
      fc.property(actions, fc.integer({ min: 1, max: 3 }), (list, batchSize) => {
        let s = fresh();
        for (const { path, op } of list) {
          try {
            if (op === "answer") s = answer(s, path, path === "/tours/0/minGroup" ? 1 : "x", src("x"));
            else if (op === "skip") s = skip(s, path);
            else s = propose(s, path, "x", src("x"), "inferred");
          } catch {
            // an illegal transition is fine; the session stays as it was
          }
        }
        const plan = next({ session: s, schema, batchSize });
        if (plan.step === "ask") {
          expect(plan.questions.length).toBeLessThanOrEqual(batchSize);
          for (const q of plan.questions) {
            const status = s.fields[q.path]?.status;
            expect(status).not.toBe("skipped");
            if (q.kind === "ask") expect(status).toBe("empty");
            if (q.kind === "confirm") expect(status).toBe("proposed");
            if (q.kind === "resolve-conflict") expect(status).toBe("conflict");
          }
          expect(new Set(paths(plan)).size).toBe(plan.questions.length);
        }
        expect(next({ session: s, schema, batchSize })).toEqual(plan);
      }),
    );
  });
});
