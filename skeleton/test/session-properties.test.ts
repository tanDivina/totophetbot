import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { canonicalJson } from "../src/canonical-json.js";
import { loadSchema } from "../src/schema/index.js";
import {
  SessionError,
  addItem,
  answer,
  approve,
  beginTurn,
  buildRecord,
  change,
  checkRecord,
  confirm,
  createSession,
  flagInvalid,
  propose,
  recordReply,
  reopen,
  resolveConflict,
  resume,
  serialize,
  skip,
  type FieldState,
  type Session,
  type Source,
} from "../src/session/index.js";
import { tourSchema } from "./helpers/tour-schema.js";

const schema = loadSchema(tourSchema());
const fresh = (): Session => createSession(schema, { language: "en" });

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

// ---------------------------------------------------------------- generators

const PATHS = [
  "/name",
  "/contactEmail",
  "/contactPhone",
  "/tours/0/title",
  "/tours/0/minGroup",
  "/tours/0/maxGroup",
  "/tours/0/price",
  "/tours/1/title",
  "/tours/1/maxGroup",
  "/bogus", // an unknown path: transitions must refuse it
];
const pathArb = fc.constantFrom(...PATHS);
// JSON-safe values only (no -0, NaN or undefined), since sessions are JSON
const valueArb: fc.Arbitrary<unknown> = fc.oneof(
  fc.string(),
  fc.integer({ min: -5, max: 30 }),
  fc.boolean(),
  fc.constant(null),
  fc.record({ a: fc.string() }),
  fc.array(fc.integer(), { maxLength: 3 }),
);
const sourceArb: fc.Arbitrary<Source> = fc.record({
  kind: fc.constantFrom("reply" as const, "document" as const),
  turn: fc.nat(5),
  quote: fc.string(),
});

type Op =
  | { t: "propose"; path: string; value: unknown; source: Source; reason: "inferred" | "needs-confirmation"; assumption: string | undefined }
  | { t: "confirm"; path: string }
  | { t: "answer"; path: string; value: unknown; source: Source }
  | { t: "skip"; path: string }
  | { t: "reopen"; path: string }
  | { t: "change"; path: string; value: unknown; source: Source }
  | { t: "resolve"; path: string; choice: "kept" | "incoming" }
  | { t: "flag"; paths: string[]; reason: "value" | "rule" }
  | { t: "check" }
  | { t: "approve"; hash: string }
  | { t: "addItem"; arrayPath: string }
  | { t: "beginTurn"; asked: string[] }
  | { t: "reply"; text: string };

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.record({
    t: fc.constant("propose" as const),
    path: pathArb,
    value: valueArb,
    source: sourceArb,
    reason: fc.constantFrom("inferred" as const, "needs-confirmation" as const),
    assumption: fc.option(fc.string(), { nil: undefined }),
  }),
  fc.record({ t: fc.constant("confirm" as const), path: pathArb }),
  fc.record({ t: fc.constant("answer" as const), path: pathArb, value: valueArb, source: sourceArb }),
  fc.record({ t: fc.constant("skip" as const), path: pathArb }),
  fc.record({ t: fc.constant("reopen" as const), path: pathArb }),
  fc.record({ t: fc.constant("change" as const), path: pathArb, value: valueArb, source: sourceArb }),
  fc.record({ t: fc.constant("resolve" as const), path: pathArb, choice: fc.constantFrom("kept" as const, "incoming" as const) }),
  fc.record({
    t: fc.constant("flag" as const),
    paths: fc.array(pathArb, { maxLength: 3 }),
    reason: fc.constantFrom("value" as const, "rule" as const),
  }),
  fc.constant({ t: "check" as const }),
  fc.record({ t: fc.constant("approve" as const), hash: fc.string() }),
  fc.record({ t: fc.constant("addItem" as const), arrayPath: fc.constantFrom("/tours", "/tours", "/name") }),
  fc.record({ t: fc.constant("beginTurn" as const), asked: fc.array(pathArb, { maxLength: 3 }) }),
  fc.record({ t: fc.constant("reply" as const), text: fc.string() }),
);

function run(s: Session, op: Op): Session {
  switch (op.t) {
    case "propose":
      return propose(s, op.path, op.value, op.source, op.reason, op.assumption);
    case "confirm":
      return confirm(s, op.path);
    case "answer":
      return answer(s, op.path, op.value, op.source);
    case "skip":
      return skip(s, op.path);
    case "reopen":
      return reopen(s, op.path);
    case "change":
      return change(s, op.path, op.value, op.source);
    case "resolve":
      return resolveConflict(s, op.path, op.choice);
    case "flag":
      return flagInvalid(s, op.paths, op.reason);
    case "check":
      return checkRecord(s, schema);
    case "approve":
      return approve(s, op.hash, "2026-12-01T00:00:00.000Z");
    case "addItem":
      return addItem(s, schema, op.arrayPath);
    case "beginTurn":
      return beginTurn(s, op.asked);
    case "reply":
      return recordReply(s, op.text);
  }
}

/** A refused transition leaves the session as it was. Any other error is a bug. */
function apply(s: Session, op: Op): Session {
  try {
    return run(s, op);
  } catch (e) {
    if (e instanceof SessionError) return s;
    throw e;
  }
}

// ---------------------------------------------------------------- invariants

const ALLOWED_KEYS: Record<FieldState["status"], string[]> = {
  empty: ["status"],
  skipped: ["status"],
  confirmed: ["status", "value", "source"],
  proposed: ["status", "value", "source", "reason", "assumption"],
  conflict: ["status", "kept", "incoming"],
};

function checkInvariants(s: Session): void {
  // one entry per known path, and no others
  expect(Object.keys(s.fields).sort()).toEqual(schema.fields(s).map((i) => i.path).sort());

  // exactly one valid state per field, and a value always has a source (R2.1, R4.4)
  for (const [path, state] of Object.entries(s.fields)) {
    expect(Object.keys(ALLOWED_KEYS), path).toContain(state.status);
    for (const key of Object.keys(state)) expect(ALLOWED_KEYS[state.status], `${path} ${key}`).toContain(key);
    if (state.status === "confirmed" || state.status === "proposed") {
      expect(state, path).toHaveProperty("value");
      expect(["reply", "document"]).toContain(state.source.kind);
      expect(typeof state.source.quote).toBe("string");
    }
    if (state.status === "conflict") {
      for (const side of [state.kept, state.incoming]) {
        expect(side).toHaveProperty("value");
        expect(typeof side.source.quote).toBe("string");
      }
    }
  }

  // the invalid map only names askable fields
  for (const [path, reason] of Object.entries(s.invalid)) {
    expect(["value", "rule"]).toContain(reason);
    expect(s.fields[path], path).toBeDefined();
    expect(s.fields[path]?.status, path).not.toBe("skipped");
  }

  // approval exists only when approved (R5.2)
  expect(s.approval !== undefined).toBe(s.step === "approved");

  // approval steps are reachable only when the interview really is complete (R3.3, R3.4)
  if (s.step !== "interviewing") {
    expect(s.invalid).toEqual({});
    for (const state of Object.values(s.fields)) expect(["proposed", "conflict"]).not.toContain(state.status);
    for (const info of schema.fields(s)) {
      if (info.required) expect(["confirmed", "skipped"]).toContain(s.fields[info.path]?.status);
    }
  }
}

// ---------------------------------------------------------------- properties

describe("session properties", () => {
  it("any transition sequence keeps the invariants, never mutates, and round-trips through serialize and resume", () => {
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 40 }), (ops) => {
        let s = deepFreeze(fresh());
        for (const op of ops) {
          const prev = s;
          s = deepFreeze(apply(prev, op));
          checkInvariants(s);
          expect(resume(serialize(s), schema)).toEqual(s); // R2.4

          if (s.step === "approved") {
            // only `approve` (or a no-op check) can leave or enter this step, and neither changes a field
            expect(s.fields).toEqual(prev.fields);
            expect(s.arrays).toEqual(prev.arrays);
            expect(s.invalid).toEqual(prev.invalid);
          }
        }
      }),
      { numRuns: 200 },
    );
  });

  it("a session that reaches approval resumes to an identical approved state", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 40 }),
        fc.string({ minLength: 1 }),
        fc.integer({ min: 1, max: 20 }),
        fc.nat(20),
        fc.string(),
        (name, title, minGroup, extra, hash) => {
          const src = (quote: string): Source => ({ kind: "reply", turn: 0, quote });
          let s = fresh();
          s = answer(s, "/name", name, src(name));
          s = answer(s, "/tours/0/title", title, src(title));
          s = answer(s, "/tours/0/minGroup", minGroup, src("min"));
          s = answer(s, "/tours/0/maxGroup", minGroup + extra, src("max"));
          s = checkRecord(s, schema);
          expect(s.step).toBe("approval");
          expect(schema.validate(buildRecord(s)).ok).toBe(true);
          s = approve(s, hash, "2026-12-01T00:00:00.000Z");
          expect(resume(serialize(s), schema)).toEqual(s);
        },
      ),
    );
  });

  it("any change to an approved session invalidates the approval (R2.3)", () => {
    const edits: ((s: Session, path: string, value: unknown) => Session)[] = [
      (s, path, value) => change(s, path, value, { kind: "reply", turn: 1, quote: "q" }),
      (s, path) => skip(s, path),
      (s, path) => reopen(s, path),
      (s, path) => flagInvalid(s, [path], "rule"),
      (s) => addItem(s, schema, "/tours"),
    ];
    const required = ["/name", "/tours/0/title", "/tours/0/minGroup", "/tours/0/maxGroup"];
    fc.assert(
      fc.property(fc.constantFrom(...required), valueArb, fc.nat(edits.length - 1), (path, value, which) => {
        const src: Source = { kind: "reply", turn: 0, quote: "q" };
        let s = fresh();
        s = answer(s, "/name", "Casa", src);
        s = answer(s, "/tours/0/title", "Hike", src);
        s = answer(s, "/tours/0/minGroup", 2, src);
        s = answer(s, "/tours/0/maxGroup", 8, src);
        s = approve(checkRecord(s, schema), "h", "2026-12-01T00:00:00.000Z");

        const next = edits[which]!(s, path, value);
        expect(next.step).toBe("interviewing");
        expect(next.approval).toBeUndefined();
        checkInvariants(next);
      }),
    );
  });

  it("answering a confirmed field conflicts exactly when the value differs (R4.3)", () => {
    fc.assert(
      fc.property(valueArb, valueArb, sourceArb, sourceArb, (first, second, s1, s2) => {
        const confirmed = answer(fresh(), "/name", first, s1);
        const after = answer(confirmed, "/name", second, s2);
        if (canonicalJson(first) === canonicalJson(second)) {
          expect(after).toBe(confirmed);
        } else {
          expect(after.fields["/name"]).toEqual({
            status: "conflict",
            kept: { value: first, source: s1 },
            incoming: { value: second, source: s2 },
          });
          const kept = resolveConflict(after, "/name", "kept");
          const incoming = resolveConflict(after, "/name", "incoming");
          expect(kept.fields["/name"]).toEqual({ status: "confirmed", value: first, source: s1 });
          expect(incoming.fields["/name"]).toEqual({ status: "confirmed", value: second, source: s2 });
        }
      }),
    );
  });

  it("a cross-field rule failure is flagged on maxGroup and clears when the answer is fixed (R3.4)", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 30 }), fc.integer({ min: -5, max: 40 }), (minGroup, maxGroup) => {
        const src: Source = { kind: "reply", turn: 0, quote: "q" };
        let s = fresh();
        s = answer(s, "/name", "Casa", src);
        s = answer(s, "/tours/0/title", "Hike", src);
        s = answer(s, "/tours/0/minGroup", minGroup, src);
        s = answer(s, "/tours/0/maxGroup", maxGroup, src);
        const checked = checkRecord(s, schema);
        checkInvariants(checked);

        if (maxGroup >= minGroup) {
          expect(checked.step).toBe("approval");
          expect(checked.invalid).toEqual({});
        } else {
          expect(checked.step).toBe("interviewing");
          expect(checked.invalid).toEqual({ "/tours/0/maxGroup": "rule" });
          const fixed = checkRecord(answer(checked, "/tours/0/maxGroup", minGroup, src), schema);
          expect(fixed.step).toBe("approval");
          expect(fixed.invalid).toEqual({});
        }
      }),
    );
  });

  it("serialize is stable: equal sessions give equal text", () => {
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 25 }), (ops) => {
        let s = fresh();
        for (const op of ops) s = apply(s, op);
        const reordered: Session = {
          ...s,
          fields: Object.fromEntries(Object.entries(s.fields).reverse()),
          invalid: Object.fromEntries(Object.entries(s.invalid).reverse()),
        };
        expect(serialize(reordered)).toBe(serialize(s));
      }),
    );
  });
});
