import { describe, expect, it } from "vitest";
import { loadSchema } from "../src/schema/index.js";
import {
  SessionError,
  addItem,
  answer,
  approve,
  beginTurn,
  checkRecord,
  createSession,
  flagInvalid,
  propose,
  recordReply,
  resume,
  serialize,
  skip,
  type Session,
  type Source,
} from "../src/session/index.js";
import { tourSchema } from "./helpers/tour-schema.js";

const schema = loadSchema(tourSchema());
const src = (quote: string, turn = 0): Source => ({ kind: "reply", turn, quote });

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    if (e instanceof SessionError) return e.code;
    throw e;
  }
  return undefined;
};

/** A session that uses every part of the type. */
function busySession(): Session {
  let s = createSession(schema, { language: "es", documents: [{ name: "README", text: "Tours at dawn" }] });
  s = addItem(s, schema, "/tours");
  s = beginTurn(s, ["/name", "/tours/0/title"]);
  s = recordReply(s, "Casa del Sol, y el tour del amanecer");
  s = answer(s, "/name", "Casa del Sol", src("Casa del Sol", 0));
  s = answer(s, "/name", "Casa Sol", src("Casa Sol", 1)); // conflict
  s = propose(s, "/tours/0/title", "Sunrise hike", { kind: "document", turn: 0, quote: "Tours at dawn" }, "needs-confirmation");
  s = propose(s, "/tours/0/minGroup", 2, src("early", 0), "inferred", "assumed two");
  s = answer(s, "/tours/0/maxGroup", { weird: [1, null, "x"] }, src("x"));
  s = skip(s, "/contactPhone");
  s = flagInvalid(s, ["/tours/0/maxGroup"], "value");
  return s;
}

function approvedSession(): Session {
  let s = createSession(schema, { language: "en" });
  s = answer(s, "/name", "Casa del Sol", src("Casa del Sol"));
  s = answer(s, "/tours/0/title", "Sunrise hike", src("Sunrise hike"));
  s = answer(s, "/tours/0/minGroup", 2, src("2"));
  s = answer(s, "/tours/0/maxGroup", 8, src("8"));
  return approve(checkRecord(s, schema), "hash-1", "2026-12-01T00:00:00.000Z");
}

describe("serialize and resume (R2.4)", () => {
  it("resumes to an identical state", () => {
    for (const s of [createSession(schema, { language: "en" }), busySession(), approvedSession()]) {
      expect(resume(serialize(s), schema)).toEqual(s);
    }
  });

  it("the busy session really covers every status", () => {
    const statuses = new Set(Object.values(busySession().fields).map((f) => f.status));
    expect([...statuses].sort()).toEqual(["confirmed", "conflict", "empty", "proposed", "skipped"]);
  });

  it("writes keys in a stable order", () => {
    const a = createSession(schema, { language: "en" });
    const reversed: Session = { ...a, fields: Object.fromEntries(Object.entries(a.fields).reverse()) };
    expect(serialize(reversed)).toBe(serialize(a));
  });

  it("is idempotent through a second round trip", () => {
    const text = serialize(busySession());
    expect(serialize(resume(text, schema))).toBe(text);
  });
});

describe("resume rejects a session that does not fit", () => {
  const edit = (change: (raw: Record<string, any>) => void, base: Session = busySession()): string => {
    const raw = JSON.parse(serialize(base)) as Record<string, any>;
    change(raw);
    return JSON.stringify(raw);
  };

  it("rejects text that is not JSON or not an object", () => {
    expect(codeOf(() => resume("{nope", schema))).toBe("invalid-session");
    expect(codeOf(() => resume("[]", schema))).toBe("invalid-session");
    expect(codeOf(() => resume("null", schema))).toBe("invalid-session");
  });

  it("rejects another version", () => {
    expect(codeOf(() => resume(edit((r) => (r["version"] = 2)), schema))).toBe("invalid-session");
  });

  it("rejects a session saved with another schema", () => {
    const other = loadSchema({ type: "object", required: ["a"], properties: { a: { type: "string" } } });
    expect(codeOf(() => resume(serialize(busySession()), other))).toBe("schema-mismatch");
  });

  it("rejects a path the schema does not have", () => {
    expect(codeOf(() => resume(edit((r) => (r["fields"]["/bogus"] = { status: "empty" })), schema))).toBe(
      "invalid-session",
    );
  });

  it("rejects a missing field or an item count that does not match the fields", () => {
    expect(codeOf(() => resume(edit((r) => delete r["fields"]["/name"]), schema))).toBe("invalid-session");
    expect(codeOf(() => resume(edit((r) => (r["arrays"]["/tours"] = 3)), schema))).toBe("invalid-session");
    expect(codeOf(() => resume(edit((r) => (r["arrays"]["/name"] = 2)), schema))).toBe("invalid-session");
    expect(codeOf(() => resume(edit((r) => (r["arrays"]["/tours"] = 0)), schema))).toBe("invalid-session");
  });

  it("rejects a malformed field state", () => {
    expect(codeOf(() => resume(edit((r) => (r["fields"]["/name"] = { status: "weird" })), schema))).toBe("invalid-session");
    expect(codeOf(() => resume(edit((r) => (r["fields"]["/name"] = { status: "confirmed", value: "a" })), schema))).toBe(
      "invalid-session",
    );
    expect(
      codeOf(() =>
        resume(edit((r) => (r["fields"]["/name"] = { status: "confirmed", source: src("a") })), schema),
      ),
    ).toBe("invalid-session");
    expect(
      codeOf(() =>
        resume(
          edit((r) => (r["fields"]["/name"] = { status: "proposed", value: "a", source: src("a"), reason: "nope" })),
          schema,
        ),
      ),
    ).toBe("invalid-session");
  });

  it("rejects a bad invalid map", () => {
    expect(codeOf(() => resume(edit((r) => (r["invalid"]["/name"] = "other")), schema))).toBe("invalid-session");
    expect(codeOf(() => resume(edit((r) => (r["invalid"]["/bogus"] = "rule")), schema))).toBe("invalid-session");
    // /contactPhone is skipped in the busy session
    expect(codeOf(() => resume(edit((r) => (r["invalid"]["/contactPhone"] = "rule")), schema))).toBe("invalid-session");
  });

  it("rejects an approval that does not match the step", () => {
    expect(codeOf(() => resume(edit((r) => (r["approval"] = { hash: "h", at: "t" })), schema))).toBe("invalid-session");
    expect(codeOf(() => resume(edit((r) => delete r["approval"], approvedSession()), schema))).toBe("invalid-session");
    expect(codeOf(() => resume(edit((r) => (r["step"] = "done")), schema))).toBe("invalid-session");
  });

  it("rejects malformed turns and documents", () => {
    expect(codeOf(() => resume(edit((r) => (r["turns"][0]["index"] = 4)), schema))).toBe("invalid-session");
    expect(codeOf(() => resume(edit((r) => (r["turns"][0]["asked"] = ["/bogus"])), schema))).toBe("invalid-session");
    expect(codeOf(() => resume(edit((r) => (r["documents"][0] = { name: 1 })), schema))).toBe("invalid-session");
  });

  it("does not echo values in error messages", () => {
    try {
      resume(edit((r) => (r["fields"]["/name"] = { status: "confirmed", value: "SECRET-VALUE" })), schema);
      throw new Error("should have failed");
    } catch (e) {
      expect(e).toBeInstanceOf(SessionError);
      expect((e as Error).message).not.toContain("SECRET-VALUE");
    }
  });
});
