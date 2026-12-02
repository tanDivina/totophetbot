import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { canonicalJson, sha256Hex } from "../src/canonical-json.js";
import { SessionError, answer, change, createSession, propose, skip, type Session } from "../src/session/index.js";
import {
  SummaryError,
  approveSession,
  buildSummary,
  hashSummary,
  type Summary,
} from "../src/summary/index.js";
import {
  APPROVED_AT,
  approvedSession,
  baseConfig,
  readySession,
  schema,
  src,
  type TourConfig,
} from "./helpers/ready-session.js";

function summaryOf(session: Session): Summary {
  const result = buildSummary(session, schema);
  if (!result.ok) throw new Error(`expected a summary, got pending fields: ${result.fields.join(", ")}`);
  return result.summary;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

describe("buildSummary: rows and record (R5.1)", () => {
  it("has one row per confirmed or skipped field, in ask order, with schema titles as labels", () => {
    const summary = summaryOf(readySession({ ...baseConfig, skipPhone: true }));
    expect(summary.rows).toEqual([
      { path: "/name", label: "Business name", status: "confirmed", value: "Casa del Sol" },
      { path: "/contactPhone", label: "contactPhone", status: "skipped" },
      { path: "/tours/0/title", label: "title", status: "confirmed", value: "Sunrise hike" },
      { path: "/tours/0/minGroup", label: "minGroup", status: "confirmed", value: 2 },
      { path: "/tours/0/maxGroup", label: "maxGroup", status: "confirmed", value: 8 },
      { path: "/tours/0/price", label: "price", status: "confirmed", value: 40 },
    ]);
  });

  it("builds the record from confirmed values only", () => {
    const summary = summaryOf(readySession({ ...baseConfig, skipPhone: true }));
    expect(summary.record).toEqual({
      name: "Casa del Sol",
      tours: [{ title: "Sunrise hike", minGroup: 2, maxGroup: 8, price: 40 }],
    });
    expect(summary.skipped).toEqual(["/contactPhone"]);
  });

  it("accepts a session where every required field was skipped (R2.2)", () => {
    let s = createSession(schema, { language: "en" });
    for (const path of ["/name", "/tours/0/title", "/tours/0/minGroup", "/tours/0/maxGroup"]) s = skip(s, path);
    const summary = summaryOf(s);
    expect(summary.record).toEqual({});
    expect(summary.rows.map((r) => r.status)).toEqual(["skipped", "skipped", "skipped", "skipped"]);
  });

  it("does not change the session it reads", () => {
    const frozen = deepFreeze(readySession());
    const before = JSON.stringify(frozen);
    expect(buildSummary(frozen, schema).ok).toBe(true);
    expect(JSON.stringify(frozen)).toBe(before);
  });

  it("builds the same summary for a session that is ready but was never checked", () => {
    let s = readySession();
    s = { ...s, step: "interviewing" };
    expect(summaryOf(s).hash).toBe(summaryOf(readySession()).hash);
  });
});

describe("buildSummary: refuses a session that still has work to do", () => {
  it("lists the required fields that are still empty, sorted", () => {
    const result = buildSummary(createSession(schema, { language: "en" }), schema);
    expect(result).toEqual({
      ok: false,
      fields: ["/name", "/tours/0/maxGroup", "/tours/0/minGroup", "/tours/0/title"],
    });
  });

  it("lists a proposed field", () => {
    const s = propose(readySession(), "/contactEmail", "a@b.co", src("a@b.co"), "inferred");
    expect(buildSummary(s, schema)).toEqual({ ok: false, fields: ["/contactEmail"] });
  });

  it("lists a field in conflict", () => {
    const s = answer(readySession(), "/name", "Other", src("Other"));
    expect(s.fields["/name"]?.status).toBe("conflict");
    expect(buildSummary(s, schema)).toEqual({ ok: false, fields: ["/name"] });
  });

  it("lists the field that breaks a whole-record rule", () => {
    let s = createSession(schema, { language: "en" });
    s = answer(s, "/name", "Casa del Sol", src("Casa del Sol"));
    s = answer(s, "/tours/0/title", "Sunrise hike", src("Sunrise hike"));
    s = answer(s, "/tours/0/minGroup", 5, src("5"));
    s = answer(s, "/tours/0/maxGroup", 3, src("3"));
    expect(buildSummary(s, schema)).toEqual({ ok: false, fields: ["/tours/0/maxGroup"] });
  });
});

describe("hashSummary", () => {
  it("is sha-256 hex over the canonical JSON of the record and the sorted skipped paths", () => {
    const record = { b: 1, a: { d: 2, c: [3] } };
    const expected = sha256Hex(canonicalJson({ record, skipped: ["/x", "/y"] }));
    expect(hashSummary(record, ["/y", "/x"])).toBe(expected);
    expect(expected).toMatch(/^[0-9a-f]{64}$/);
  });

  it("matches the hash on a built summary", () => {
    const summary = summaryOf(readySession());
    expect(summary.hash).toBe(hashSummary(summary.record, summary.skipped));
  });

  it("does not depend on the order the fields were answered in", () => {
    let s = createSession(schema, { language: "en" });
    s = answer(s, "/tours/0/maxGroup", 8, src("8"));
    s = answer(s, "/tours/0/minGroup", 2, src("2"));
    s = answer(s, "/tours/0/price", 40, src("40"));
    s = answer(s, "/tours/0/title", "Sunrise hike", src("Sunrise hike"));
    s = answer(s, "/name", "Casa del Sol", src("Casa del Sol"));
    expect(summaryOf(s).hash).toBe(summaryOf(readySession()).hash);
  });

  it("does not depend on the source quotes", () => {
    let s = readySession();
    s = change(s, "/name", "Casa del Sol", src("a different quote"));
    expect(summaryOf(s).hash).toBe(summaryOf(readySession()).hash);
  });

  it("changes when a field is skipped, because skipped paths are hashed", () => {
    expect(summaryOf(readySession({ ...baseConfig, skipPhone: true })).hash).not.toBe(
      summaryOf(readySession()).hash,
    );
  });
});

describe("approveSession (R5.2)", () => {
  it("records the hash of the current summary and the time", () => {
    const approved = approveSession(readySession(), schema, APPROVED_AT);
    expect(approved.step).toBe("approved");
    expect(approved.approval).toEqual({ hash: summaryOf(readySession()).hash, at: APPROVED_AT });
  });

  it("keeps the approved hash when the summary is built again", () => {
    const approved = approvedSession();
    expect(summaryOf(approved).hash).toBe(approved.approval?.hash);
  });

  it("drops the approval when a field changes", () => {
    const edited = change(approvedSession(), "/name", "Other", src("Other"));
    expect(edited.step).toBe("interviewing");
    expect(edited.approval).toBeUndefined();
  });

  it("throws SummaryError, naming the fields, when the session is not complete", () => {
    const s = propose(readySession(), "/contactEmail", "a@b.co", src("a@b.co"), "inferred");
    let error: unknown;
    try {
      approveSession(s, schema, APPROVED_AT);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(SummaryError);
    expect((error as SummaryError).fields).toEqual(["/contactEmail"]);
    expect((error as SummaryError).message).not.toContain("a@b.co");
  });

  it("throws SessionError when the session is complete but its step was never moved to approval", () => {
    const unchecked: Session = { ...readySession(), step: "interviewing" };
    expect(() => approveSession(unchecked, schema, APPROVED_AT)).toThrow(SessionError);
  });
});

// ---------------------------------------------------------------- properties (R6.3)

const nameArb = fc.string({ minLength: 1, maxLength: 40 });
const configArb: fc.Arbitrary<TourConfig> = fc.record({
  name: nameArb,
  title: fc.string({ minLength: 1, maxLength: 30 }),
  minGroup: fc.integer({ min: 1, max: 10 }),
  maxGroup: fc.integer({ min: 10, max: 30 }),
  price: fc.option(fc.integer({ min: 0, max: 1000 }), { nil: null }),
  skipPhone: fc.boolean(),
});

// One confirmed value replaced by another value that is still valid for the whole record
// (minGroup stays at most 10 and maxGroup at least 10, so the cross-field rule always holds).
const changeArb: fc.Arbitrary<readonly [string, unknown]> = fc.oneof(
  fc.tuple(fc.constant("/name"), nameArb),
  fc.tuple(fc.constant("/tours/0/title"), fc.string({ minLength: 1, maxLength: 30 })),
  fc.tuple(fc.constant("/tours/0/minGroup"), fc.integer({ min: 1, max: 10 })),
  fc.tuple(fc.constant("/tours/0/maxGroup"), fc.integer({ min: 10, max: 30 })),
  fc.tuple(fc.constant("/tours/0/price"), fc.integer({ min: 0, max: 1000 })),
);

describe("summary hash properties", () => {
  it("changes whenever any confirmed value changes", () => {
    fc.assert(
      fc.property(configArb, changeArb, (config, [path, value]) => {
        const s = readySession(config);
        const state = s.fields[path];
        const old = state?.status === "confirmed" ? state.value : undefined;
        fc.pre(canonicalJson(old) !== canonicalJson(value));

        const edited = change(s, path, value, src("edited"));
        expect(summaryOf(edited).hash).not.toBe(summaryOf(s).hash);
      }),
      { numRuns: 200 },
    );
  });

  it("is equal exactly when the confirmed values and the skipped paths are equal", () => {
    fc.assert(
      fc.property(configArb, configArb, (a, b) => {
        const same = canonicalJson(a) === canonicalJson(b);
        expect(summaryOf(readySession(a)).hash === summaryOf(readySession(b)).hash).toBe(same);
      }),
      { numRuns: 200 },
    );
  });

  it("does not depend on the key order of the record", () => {
    const entriesArb = fc.uniqueArray(
      fc.tuple(fc.constantFrom("a", "b", "c", "d", "e"), fc.integer()),
      { selector: ([key]) => key, maxLength: 5 },
    );
    fc.assert(
      fc.property(entriesArb, (entries) => {
        const forward = Object.fromEntries(entries);
        const backward = Object.fromEntries([...entries].reverse());
        expect(hashSummary(forward, [])).toBe(hashSummary(backward, []));
      }),
    );
  });

  it("changes when the skipped paths change", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.constantFrom("/a", "/b", "/c", "/d"), { maxLength: 4 }),
        fc.constantFrom("/a", "/b", "/c", "/d"),
        (skipped, extra) => {
          fc.pre(!skipped.includes(extra));
          expect(hashSummary({}, [...skipped, extra])).not.toBe(hashSummary({}, skipped));
        },
      ),
    );
  });
});
