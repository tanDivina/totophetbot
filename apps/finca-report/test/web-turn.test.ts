import { readFileSync } from "node:fs";
import {
  FakeProvider,
  beginTurn,
  createSession,
  loadSchema,
  recordReply,
  resume,
  serialize,
  type ToolRequest,
} from "@totophetbot/skeleton";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readTurnResult, postTurn } from "../src/web/api.js";
import { HTTP_STATUS, MAX_REPLY_CHARS, MAX_SESSION_CHARS, parseTurnBody, runTurn } from "../src/web/turn.js";

// The one server operation, driven by the scripted fake provider. No network, no keys.
// All names and amounts are fictional.

const raw = JSON.parse(readFileSync(new URL("../schema.json", import.meta.url), "utf8")) as Record<string, unknown>;
const schema = loadSchema(raw);

const NAME = "/plots/0/name";
const DATE = "/reportDate";
const REPLY = "Hoy trabajamos en el lote alto";

const extraction = (over: Record<string, unknown> = {}) => ({ proposals: [], skips: [], unclear: [], confirms: [], ...over });
const nameProposal = { path: NAME, value: "lote alto", quote: "lote alto", origin: "reply", certainty: "stated" };

/** A session with a begun turn and no reply yet: what the browser posts. */
const pending = (language = "es", asked: string[] = [NAME]) =>
  serialize(beginTurn(createSession(schema, { language }), asked));

const systemOf = (provider: FakeProvider): string => (provider.calls[0]?.request as ToolRequest).system;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("runTurn", () => {
  it("stores the reply, runs the extractor, and returns the new session", async () => {
    const provider = new FakeProvider([{ toolInput: extraction({ proposals: [nameProposal] }) }]);
    const outcome = await runTurn({ schema, provider, session: pending(), reply: REPLY });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.response).toMatchObject({ couldNotRead: false, understood: true });
    const session = resume(outcome.response.session, schema);
    expect(session.fields[NAME]).toMatchObject({ status: "confirmed", value: "lote alto" });
    expect(session.turns).toHaveLength(1);
    expect(session.turns[0]?.reply).toBe(REPLY);
    expect(provider.calls).toHaveLength(1);
  });

  it("adds the Spanish app prompt to the model call for a Spanish session", async () => {
    const provider = new FakeProvider([{ toolInput: extraction() }]);
    await runTurn({ schema, provider, session: pending("es"), reply: REPLY });
    expect(systemOf(provider)).toContain("español");
  });

  it("gives the device date to the prompt, so 'ayer' can become a full date", async () => {
    const provider = new FakeProvider([{ toolInput: extraction() }]);
    await runTurn({ schema, provider, session: pending("es", [DATE]), reply: "fue ayer", today: "2026-03-15" });
    expect(systemOf(provider)).toContain("Hoy es 2026-03-15");
  });

  it("tells the model not to guess a date when none was given", async () => {
    const provider = new FakeProvider([{ toolInput: extraction() }]);
    await runTurn({ schema, provider, session: pending("es", [DATE]), reply: "fue ayer" });
    expect(systemOf(provider)).not.toContain("Hoy es ");
    expect(systemOf(provider)).toContain("No convierta");
  });

  it("stores a spoken 'ayer' as a proposed full date, never as a confirmed one", async () => {
    const proposal = {
      path: DATE,
      value: "2026-03-14",
      quote: "ayer",
      origin: "reply",
      certainty: "inferred",
      assumption: "ayer leído como 2026-03-14",
    };
    const provider = new FakeProvider([{ toolInput: extraction({ proposals: [proposal] }) }]);
    const outcome = await runTurn({
      schema,
      provider,
      session: pending("es", [DATE]),
      reply: "fue ayer",
      today: "2026-03-15",
    });
    if (!outcome.ok) throw new Error("expected a session");
    expect(resume(outcome.response.session, schema).fields[DATE]).toMatchObject({
      status: "proposed",
      value: "2026-03-14",
    });
  });

  it("says nothing was understood when the model found no answer", async () => {
    const provider = new FakeProvider([{ toolInput: extraction() }]);
    const outcome = await runTurn({ schema, provider, session: pending(), reply: "mm" });
    expect(outcome.ok && outcome.response).toMatchObject({ couldNotRead: false, understood: false });
  });

  it("rejects a value whose quote is not in the reply, so the model cannot invent an answer", async () => {
    const invented = { ...nameProposal, value: "lote inventado", quote: "lote inventado" };
    const provider = new FakeProvider([{ toolInput: extraction({ proposals: [invented] }) }]);
    const outcome = await runTurn({ schema, provider, session: pending(), reply: REPLY });
    if (!outcome.ok) throw new Error("expected a session");
    expect(resume(outcome.response.session, schema).fields[NAME]).toEqual({ status: "empty" });
    expect(outcome.response.understood).toBe(false);
  });

  it("reports malformed model output as couldNotRead", async () => {
    const provider = new FakeProvider([{ toolInput: { proposals: "nope" } }]);
    const outcome = await runTurn({ schema, provider, session: pending(), reply: REPLY });
    if (!outcome.ok) throw new Error("expected a session");
    expect(outcome.response).toMatchObject({ couldNotRead: true, understood: false });
  });

  it("treats a model that returns no tool call as couldNotRead, not as an outage", async () => {
    const provider = new FakeProvider([{ fail: "no-tool-call" }]);
    const outcome = await runTurn({ schema, provider, session: pending(), reply: REPLY });
    expect(outcome.ok && outcome.response.couldNotRead).toBe(true);
  });

  it("returns model-unavailable when the provider call fails, and logs no answer text", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const provider = new FakeProvider([{ fail: "provider-error" }]);
    const outcome = await runTurn({ schema, provider, session: pending(), reply: REPLY });
    expect(outcome).toMatchObject({ ok: false, error: { code: "model-unavailable" } });
    expect(JSON.stringify(spy.mock.calls)).not.toContain("lote alto");
  });

  it("refuses a session that is not valid, without echoing the reply", async () => {
    const provider = new FakeProvider([]);
    for (const session of ["not json", "{}", "[]"]) {
      const outcome = await runTurn({ schema, provider, session, reply: REPLY });
      expect(outcome).toMatchObject({ ok: false, error: { code: "invalid-session" } });
      expect(JSON.stringify(outcome)).not.toContain("lote alto");
    }
    expect(provider.calls).toHaveLength(0);
  });

  it("refuses a session saved under another schema", async () => {
    const other = loadSchema({ ...raw, $id: "https://example.com/other.json" });
    const session = serialize(beginTurn(createSession(other, { language: "es" }), [NAME]));
    const outcome = await runTurn({ schema, provider: new FakeProvider([]), session, reply: REPLY });
    expect(outcome).toMatchObject({ ok: false, error: { code: "schema-mismatch" } });
  });

  it("needs a begun turn that has no reply yet", async () => {
    const none = serialize(createSession(schema, { language: "es" }));
    const replied = serialize(recordReply(beginTurn(createSession(schema, { language: "es" }), [NAME]), "hola"));
    for (const session of [none, replied]) {
      const outcome = await runTurn({ schema, provider: new FakeProvider([]), session, reply: REPLY });
      expect(outcome).toMatchObject({ ok: false, error: { code: "invalid-session" } });
    }
  });

  it("writes nothing to the console on the normal path", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const provider = new FakeProvider([{ toolInput: extraction({ proposals: [nameProposal] }) }]);
    await runTurn({ schema, provider, session: pending(), reply: REPLY });
    await runTurn({ schema, provider: new FakeProvider([]), session: "not json", reply: REPLY });
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

describe("parseTurnBody", () => {
  it("accepts a session string and a reply", () => {
    expect(parseTurnBody({ session: "{}", reply: " hola " })).toEqual({ ok: true, session: "{}", reply: " hola " });
  });

  it("keeps a real device date and drops anything else", () => {
    expect(parseTurnBody({ session: "{}", reply: "hola", today: "2026-03-15" })).toEqual({
      ok: true,
      session: "{}",
      reply: "hola",
      today: "2026-03-15",
    });
    for (const today of ["ayer", "2026-02-30", "", 5, null]) {
      expect(parseTurnBody({ session: "{}", reply: "hola", today })).toEqual({ ok: true, session: "{}", reply: "hola" });
    }
  });

  it("rejects anything else with bad-request", () => {
    const bad: unknown[] = [
      null,
      [],
      "text",
      {},
      { session: "{}" },
      { reply: "hi" },
      { session: 5, reply: "hi" },
      { session: "", reply: "hi" },
      { session: "{}", reply: "" },
      { session: "{}", reply: "   " },
      { session: "{}", reply: 7 },
      { session: "x".repeat(MAX_SESSION_CHARS + 1), reply: "hi" },
      { session: "{}", reply: "x".repeat(MAX_REPLY_CHARS + 1) },
    ];
    for (const body of bad) {
      const parsed = parseTurnBody(body);
      expect(parsed.ok, JSON.stringify(body)?.slice(0, 40)).toBe(false);
      if (!parsed.ok) expect(parsed.error.code).toBe("bad-request");
    }
  });

  it("accepts a reply of exactly the largest size", () => {
    expect(parseTurnBody({ session: "{}", reply: "x".repeat(MAX_REPLY_CHARS) }).ok).toBe(true);
  });
});

describe("the route's error codes", () => {
  it("map to HTTP statuses, including the two limits the guard answers with 429", () => {
    expect(HTTP_STATUS["rate-limited"]).toBe(429);
    expect(HTTP_STATUS["too-many-turns"]).toBe(429);
    expect(HTTP_STATUS["missing-credentials"]).toBe(503);
  });

  it("are read by the client, so the person sees the right message", () => {
    expect(readTurnResult({ error: { code: "rate-limited", message: "x" } })).toEqual({ ok: false, code: "rate-limited" });
    expect(readTurnResult({ error: { code: "too-many-turns", message: "x" } })).toEqual({
      ok: false,
      code: "too-many-turns",
    });
    expect(readTurnResult({ error: { code: "nope" } })).toEqual({ ok: false, code: "internal" });
    expect(readTurnResult("text")).toEqual({ ok: false, code: "internal" });
  });
});

describe("postTurn", () => {
  it("sends the session, the reply and the device date as JSON", async () => {
    let sent: unknown;
    const result = await postTurn(
      async (_input, init) => {
        sent = JSON.parse(init.body);
        return { json: async () => ({ session: "{}", couldNotRead: false, understood: true }) };
      },
      { session: "{s}", reply: "hola", today: "2026-03-15" },
    );
    expect(sent).toEqual({ session: "{s}", reply: "hola", today: "2026-03-15" });
    expect(result).toEqual({ ok: true, response: { session: "{}", couldNotRead: false, understood: true } });
  });

  it("reports a failed request as a network error and an unreadable answer as internal", async () => {
    const down = await postTurn(async () => Promise.reject(new TypeError("offline")), { session: "s", reply: "r" });
    expect(down).toEqual({ ok: false, code: "network" });
    const garbled = await postTurn(async () => ({ json: async () => Promise.reject(new SyntaxError("bad")) }), {
      session: "s",
      reply: "r",
    });
    expect(garbled).toEqual({ ok: false, code: "internal" });
  });
});
