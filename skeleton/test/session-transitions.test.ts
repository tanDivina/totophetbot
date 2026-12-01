import { describe, expect, it } from "vitest";
import { loadSchema } from "../src/schema/index.js";
import {
  SessionError,
  addItem,
  answer,
  approve,
  beginTurn,
  change,
  checkRecord,
  confirm,
  createSession,
  flagInvalid,
  propose,
  recordReply,
  reopen,
  resolveConflict,
  skip,
  type Session,
  type Source,
} from "../src/session/index.js";
import { tourSchema } from "./helpers/tour-schema.js";

const schema = loadSchema(tourSchema());
const src = (quote: string, turn = 0): Source => ({ kind: "reply", turn, quote });
const doc = (quote: string): Source => ({ kind: "document", turn: 0, quote });
const fresh = (): Session => createSession(schema, { language: "en" });

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    if (e instanceof SessionError) return e.code;
    throw e;
  }
  return undefined;
};

function approvedSession(): Session {
  let s = fresh();
  s = answer(s, "/name", "Casa del Sol", src("Casa del Sol"));
  s = answer(s, "/tours/0/title", "Sunrise hike", src("Sunrise hike"));
  s = answer(s, "/tours/0/minGroup", 2, src("2"));
  s = answer(s, "/tours/0/maxGroup", 8, src("8"));
  s = checkRecord(s, schema);
  expect(s.step).toBe("approval");
  return approve(s, "hash-1", "2026-12-01T00:00:00.000Z");
}

describe("createSession", () => {
  it("starts every field empty, in the interviewing step", () => {
    const s = fresh();
    expect(s.version).toBe(1);
    expect(s.schemaId).toBe(schema.id);
    expect(s.language).toBe("en");
    expect(s.step).toBe("interviewing");
    expect(s.approval).toBeUndefined();
    expect(Object.keys(s.fields).sort()).toEqual(
      [
        "/contactEmail",
        "/contactPhone",
        "/name",
        "/tours/0/maxGroup",
        "/tours/0/minGroup",
        "/tours/0/price",
        "/tours/0/title",
      ].sort(),
    );
    for (const state of Object.values(s.fields)) expect(state).toEqual({ status: "empty" });
  });

  it("copies the supplied documents", () => {
    const docs = [{ name: "README", text: "hello" }];
    const s = createSession(schema, { language: "es", documents: docs });
    expect(s.documents).toEqual(docs);
    expect(s.documents[0]).not.toBe(docs[0]);
  });
});

describe("propose and confirm", () => {
  it("moves empty to proposed, then proposed to confirmed with the same source", () => {
    let s = propose(fresh(), "/name", "Casa", doc("Casa"), "needs-confirmation");
    expect(s.fields["/name"]).toEqual({
      status: "proposed",
      value: "Casa",
      source: doc("Casa"),
      reason: "needs-confirmation",
    });
    s = confirm(s, "/name");
    expect(s.fields["/name"]).toEqual({ status: "confirmed", value: "Casa", source: doc("Casa") });
  });

  it("keeps the assumption on an inferred proposal", () => {
    const s = propose(fresh(), "/name", "x", src("early"), "inferred", "early morning read as 06:00");
    expect(s.fields["/name"]).toMatchObject({ reason: "inferred", assumption: "early morning read as 06:00" });
  });

  it("proposes again over a proposal", () => {
    let s = propose(fresh(), "/name", "a", src("a"), "inferred");
    s = propose(s, "/name", "b", src("b"), "inferred");
    expect(s.fields["/name"]).toMatchObject({ status: "proposed", value: "b" });
  });

  it("refuses to propose over other statuses and to confirm anything not proposed", () => {
    const confirmed = answer(fresh(), "/name", "a", src("a"));
    expect(codeOf(() => propose(confirmed, "/name", "b", src("b"), "inferred"))).toBe("invalid-transition");
    expect(codeOf(() => propose(skip(fresh(), "/name"), "/name", "b", src("b"), "inferred"))).toBe(
      "invalid-transition",
    );
    expect(codeOf(() => confirm(fresh(), "/name"))).toBe("invalid-transition");
    expect(codeOf(() => confirm(confirmed, "/name"))).toBe("invalid-transition");
  });

  it("rejects unknown paths", () => {
    expect(codeOf(() => propose(fresh(), "/nope", 1, src("1"), "inferred"))).toBe("unknown-field");
    expect(codeOf(() => skip(fresh(), "/tours/1/title"))).toBe("unknown-field");
    expect(codeOf(() => change(fresh(), "/tours", 1, src("1")))).toBe("unknown-field");
  });
});

describe("answer", () => {
  it("confirms from empty, proposed and skipped", () => {
    expect(answer(fresh(), "/name", "a", src("a")).fields["/name"]).toEqual({
      status: "confirmed",
      value: "a",
      source: src("a"),
    });
    const proposed = propose(fresh(), "/name", "a", src("a"), "inferred");
    expect(answer(proposed, "/name", "b", src("b")).fields["/name"]).toMatchObject({ status: "confirmed", value: "b" });
    const skipped = skip(fresh(), "/name");
    expect(answer(skipped, "/name", "c", src("c")).fields["/name"]).toMatchObject({ status: "confirmed", value: "c" });
  });

  it("leaves the session as it is when the value is equal (R4.3)", () => {
    const s = answer(fresh(), "/tours/0/minGroup", 2, src("2"));
    expect(answer(s, "/tours/0/minGroup", 2, src("two"))).toBe(s);
    const o = answer(fresh(), "/name", { b: 1, a: 2 }, src("x"));
    expect(answer(o, "/name", { a: 2, b: 1 }, src("y"))).toBe(o);
  });

  it("makes a conflict when a confirmed value is contradicted (R4.3)", () => {
    const s = answer(answer(fresh(), "/name", "a", src("a", 0)), "/name", "b", src("b", 1));
    expect(s.fields["/name"]).toEqual({
      status: "conflict",
      kept: { value: "a", source: src("a", 0) },
      incoming: { value: "b", source: src("b", 1) },
    });
  });

  it("replaces a confirmed value that is flagged invalid, without a conflict", () => {
    let s = answer(fresh(), "/name", "a", src("a"));
    s = flagInvalid(s, ["/name"], "rule");
    s = answer(s, "/name", "b", src("b"));
    expect(s.fields["/name"]).toMatchObject({ status: "confirmed", value: "b" });
    expect(s.invalid).toEqual({});
  });

  it("refuses to answer a field in conflict", () => {
    const s = answer(answer(fresh(), "/name", "a", src("a")), "/name", "b", src("b"));
    expect(codeOf(() => answer(s, "/name", "c", src("c")))).toBe("invalid-transition");
  });
});

describe("resolveConflict", () => {
  const conflicted = () => answer(answer(fresh(), "/name", "a", src("a", 0)), "/name", "b", src("b", 1));

  it("keeps the old value", () => {
    expect(resolveConflict(conflicted(), "/name", "kept").fields["/name"]).toEqual({
      status: "confirmed",
      value: "a",
      source: src("a", 0),
    });
  });

  it("takes the new value", () => {
    expect(resolveConflict(conflicted(), "/name", "incoming").fields["/name"]).toEqual({
      status: "confirmed",
      value: "b",
      source: src("b", 1),
    });
  });

  it("only works on a conflict", () => {
    expect(codeOf(() => resolveConflict(fresh(), "/name", "kept"))).toBe("invalid-transition");
  });
});

describe("skip, reopen and change", () => {
  it("skips any status and is idempotent (R2.2)", () => {
    const s = skip(answer(fresh(), "/name", "a", src("a")), "/name");
    expect(s.fields["/name"]).toEqual({ status: "skipped" });
    expect(skip(s, "/name")).toBe(s);
    const conflicted = answer(answer(fresh(), "/name", "a", src("a")), "/name", "b", src("b"));
    expect(skip(conflicted, "/name").fields["/name"]).toEqual({ status: "skipped" });
  });

  it("reopens a skipped or confirmed field to empty", () => {
    expect(reopen(skip(fresh(), "/name"), "/name").fields["/name"]).toEqual({ status: "empty" });
    expect(reopen(answer(fresh(), "/name", "a", src("a")), "/name").fields["/name"]).toEqual({ status: "empty" });
  });

  it("refuses to reopen empty, proposed or conflict fields", () => {
    expect(codeOf(() => reopen(fresh(), "/name"))).toBe("invalid-transition");
    const p = propose(fresh(), "/name", "a", src("a"), "inferred");
    expect(codeOf(() => reopen(p, "/name"))).toBe("invalid-transition");
    const c = answer(answer(fresh(), "/name", "a", src("a")), "/name", "b", src("b"));
    expect(codeOf(() => reopen(c, "/name"))).toBe("invalid-transition");
  });

  it("change sets a confirmed value from any status (R2.3)", () => {
    const conflicted = answer(answer(fresh(), "/name", "a", src("a")), "/name", "b", src("b"));
    expect(change(conflicted, "/name", "c", src("c", 2)).fields["/name"]).toEqual({
      status: "confirmed",
      value: "c",
      source: src("c", 2),
    });
    expect(change(skip(fresh(), "/name"), "/name", "d", src("d")).fields["/name"]).toMatchObject({
      status: "confirmed",
      value: "d",
    });
    expect(change(answer(fresh(), "/name", "a", src("a")), "/name", "e", src("e")).fields["/name"]).toMatchObject({
      status: "confirmed",
      value: "e",
    });
  });
});

describe("flagInvalid", () => {
  it("flags a field and leaves its status and value as they are", () => {
    const s0 = answer(fresh(), "/name", "a", src("a"));
    const s1 = flagInvalid(s0, ["/name"], "value");
    expect(s1.invalid).toEqual({ "/name": "value" });
    expect(s1.fields["/name"]).toEqual(s0.fields["/name"]);
  });

  it("ignores skipped fields and rejects unknown ones", () => {
    const s = skip(fresh(), "/name");
    expect(flagInvalid(s, ["/name"], "rule")).toBe(s);
    expect(codeOf(() => flagInvalid(fresh(), ["/nope"], "rule"))).toBe("unknown-field");
  });

  it("keeps a value flag when a rule flag arrives, and lets a value flag win over a rule flag", () => {
    let s = flagInvalid(fresh(), ["/name"], "value");
    s = flagInvalid(s, ["/name"], "rule");
    expect(s.invalid["/name"]).toBe("value");
    let t = flagInvalid(fresh(), ["/name"], "rule");
    t = flagInvalid(t, ["/name"], "value");
    expect(t.invalid["/name"]).toBe("value");
  });

  it("changes nothing when there is nothing new to flag", () => {
    const s = flagInvalid(fresh(), ["/name"], "rule");
    expect(flagInvalid(s, ["/name"], "rule")).toBe(s);
    expect(flagInvalid(s, [], "rule")).toBe(s);
  });

  it("is cleared by a transition that sets, skips or reopens the field", () => {
    const flagged = () => flagInvalid(answer(fresh(), "/name", "a", src("a")), ["/name"], "rule");
    expect(change(flagged(), "/name", "b", src("b")).invalid).toEqual({});
    expect(skip(flagged(), "/name").invalid).toEqual({});
    expect(reopen(flagged(), "/name").invalid).toEqual({});
    const proposedFlag = flagInvalid(propose(fresh(), "/name", "a", src("a"), "inferred"), ["/name"], "value");
    expect(propose(proposedFlag, "/name", "b", src("b"), "inferred").invalid).toEqual({});
    expect(confirm(proposedFlag, "/name").invalid).toEqual({});
  });

  it("leaves a rule flag on another field alone", () => {
    let s = flagInvalid(answer(answer(fresh(), "/name", "a", src("a")), "/contactPhone", "1", src("1")), ["/name"], "rule");
    s = change(s, "/contactPhone", "2", src("2"));
    expect(s.invalid).toEqual({ "/name": "rule" });
  });
});

describe("approval is invalidated by any change (R2.3)", () => {
  it("approve works only from the approval step", () => {
    expect(codeOf(() => approve(fresh(), "h"))).toBe("invalid-transition");
    const done = approvedSession();
    expect(done.step).toBe("approved");
    expect(done.approval).toEqual({ hash: "hash-1", at: "2026-12-01T00:00:00.000Z" });
    expect(codeOf(() => approve(done, "h2"))).toBe("invalid-transition");
  });

  const cases: [string, (s: Session) => Session][] = [
    ["change", (s) => change(s, "/name", "other", src("other"))],
    ["change to the same value", (s) => change(s, "/name", "Casa del Sol", src("Casa del Sol"))],
    ["skip", (s) => skip(s, "/contactEmail")],
    ["reopen", (s) => reopen(s, "/name")],
    ["propose", (s) => propose(s, "/contactEmail", "a@b.co", src("a@b.co"), "inferred")],
    ["conflicting answer", (s) => answer(s, "/name", "other", src("other"))],
    ["flagInvalid", (s) => flagInvalid(s, ["/name"], "rule")],
    ["addItem", (s) => addItem(s, schema, "/tours")],
  ];
  for (const [name, run] of cases) {
    it(`${name} returns to interviewing and drops the approval`, () => {
      const next = run(approvedSession());
      expect(next.step).toBe("interviewing");
      expect(next.approval).toBeUndefined();
    });
  }

  it("an equal answer changes nothing, so the approval stays", () => {
    const done = approvedSession();
    expect(answer(done, "/name", "Casa del Sol", src("again"))).toBe(done);
  });

  it("recording a turn does not touch the approval", () => {
    const done = beginTurn(approvedSession(), ["/name"]);
    expect(done.step).toBe("approved");
    expect(done.approval).toBeDefined();
  });
});

describe("addItem", () => {
  it("adds an item and registers its fields as empty (R1.3)", () => {
    const s = addItem(fresh(), schema, "/tours");
    expect(s.arrays).toEqual({ "/tours": 2 });
    expect(s.fields["/tours/1/title"]).toEqual({ status: "empty" });
    expect(Object.keys(s.fields)).toHaveLength(11);
    expect(addItem(s, schema, "/tours").arrays).toEqual({ "/tours": 3 });
  });

  it("rejects paths that are not an array of objects", () => {
    expect(codeOf(() => addItem(fresh(), schema, "/name"))).toBe("unknown-array");
    expect(codeOf(() => addItem(fresh(), schema, "/nope"))).toBe("unknown-array");
    expect(codeOf(() => addItem(fresh(), schema, "/tours/0"))).toBe("unknown-array");
    expect(codeOf(() => addItem(fresh(), schema, ""))).toBe("unknown-array");
  });
});

describe("turns", () => {
  it("records asked fields and the reply", () => {
    let s = beginTurn(fresh(), ["/name", "/contactEmail"]);
    s = recordReply(s, "Casa del Sol");
    s = beginTurn(s, ["/contactEmail"]);
    expect(s.turns).toEqual([
      { index: 0, asked: ["/name", "/contactEmail"], reply: "Casa del Sol" },
      { index: 1, asked: ["/contactEmail"] },
    ]);
  });

  it("rejects unknown fields, a reply without a turn and a second reply", () => {
    expect(codeOf(() => beginTurn(fresh(), ["/nope"]))).toBe("unknown-field");
    expect(codeOf(() => recordReply(fresh(), "hi"))).toBe("invalid-transition");
    const s = recordReply(beginTurn(fresh(), ["/name"]), "hi");
    expect(codeOf(() => recordReply(s, "again"))).toBe("invalid-transition");
  });
});

describe("immutability", () => {
  it("never mutates the session it is given", () => {
    const deepFreeze = <T,>(v: T): T => {
      if (typeof v === "object" && v !== null && !Object.isFrozen(v)) {
        Object.freeze(v);
        for (const child of Object.values(v)) deepFreeze(child);
      }
      return v;
    };
    let s = deepFreeze(fresh());
    s = deepFreeze(propose(s, "/name", "a", src("a"), "inferred"));
    s = deepFreeze(confirm(s, "/name"));
    s = deepFreeze(answer(s, "/name", "b", src("b")));
    s = deepFreeze(resolveConflict(s, "/name", "incoming"));
    s = deepFreeze(addItem(s, schema, "/tours"));
    s = deepFreeze(beginTurn(s, ["/name"]));
    s = deepFreeze(recordReply(s, "hi"));
    s = deepFreeze(flagInvalid(s, ["/name"], "rule"));
    s = deepFreeze(skip(s, "/name"));
    s = deepFreeze(reopen(s, "/name"));
    s = deepFreeze(checkRecord(s, schema));
    expect(s.turns).toHaveLength(1);
  });
});
