import { readFileSync } from "node:fs";
import {
  FakeProvider,
  beginTurn,
  createSession,
  loadSchema,
  recordReply,
  resume,
  serialize,
  type FieldPath,
} from "@totophetbot/skeleton";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HTTP_STATUS, MAX_REPLY_CHARS, MAX_SESSION_CHARS, parseTurnBody, runTurn } from "../src/web/turn.js";
import { schema } from "./helpers/approved.js";

const DISH: FieldPath = "/recipe/dishName";
const ING_NAME: FieldPath = "/recipe/ingredients/0/name";
const AMOUNT: FieldPath = "/recipe/ingredients/0/amount";
const UNIT: FieldPath = "/recipe/ingredients/0/unit";
const WORDS: FieldPath = "/recipe/ingredients/0/original_words";
const REPLY = "Se llama arroz con leche de la Abuela Lola";

const extraction = (over: Record<string, unknown> = {}) => ({ proposals: [], skips: [], unclear: [], confirms: [], ...over });
const dishProposal = {
  path: DISH,
  value: "arroz con leche de la Abuela Lola",
  quote: "arroz con leche de la Abuela Lola",
  origin: "reply",
  certainty: "stated",
};

/** A session with a begun turn and no reply yet: what the browser posts. */
const pending = (language = "es", asked: FieldPath[] = [DISH]) =>
  serialize(beginTurn(createSession(schema, { language }), asked));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("runTurn", () => {
  it("stores the reply, runs the extractor, and returns the new session", async () => {
    const provider = new FakeProvider([{ toolInput: extraction({ proposals: [dishProposal] }) }]);
    const outcome = await runTurn({ schema, provider, session: pending(), reply: REPLY });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.response).toMatchObject({ couldNotRead: false, understood: true });
    const session = resume(outcome.response.session, schema);
    expect(session.fields[DISH]).toMatchObject({ status: "confirmed", value: "arroz con leche de la Abuela Lola" });
    expect(session.turns).toHaveLength(1);
    expect(session.turns[0]?.reply).toBe(REPLY);
    expect(provider.calls).toHaveLength(1);
  });

  it("keeps the person's own words for an amount and leaves the proposed amount unconfirmed", async () => {
    const reply = "Le echo sal, un puñito.";
    const provider = new FakeProvider([
      {
        toolInput: extraction({
          proposals: [
            { path: ING_NAME, value: "sal", quote: "sal", origin: "reply", certainty: "stated" },
            { path: WORDS, value: "un puñito", quote: "un puñito", origin: "reply", certainty: "stated" },
            {
              path: AMOUNT,
              value: "2",
              quote: "un puñito",
              origin: "reply",
              certainty: "inferred",
              assumption: "Un puñito es más o menos dos cucharadas.",
            },
            { path: UNIT, value: "cucharadas", quote: "un puñito", origin: "reply", certainty: "inferred" },
          ],
        }),
      },
    ]);
    const outcome = await runTurn({
      schema,
      provider,
      session: pending("es", [ING_NAME, AMOUNT, UNIT, WORDS]),
      reply,
    });
    if (!outcome.ok) throw new Error("expected a session");

    const session = resume(outcome.response.session, schema);
    expect(session.fields[WORDS]).toMatchObject({ status: "confirmed", value: "un puñito" });
    expect(session.fields[AMOUNT]).toMatchObject({ status: "proposed", value: "2" });
    expect(session.fields[UNIT]).toMatchObject({ status: "proposed", value: "cucharadas" });
  });

  it("adds the app prompt in the session language to the model call", async () => {
    const provider = new FakeProvider([{ toolInput: extraction() }]);
    await runTurn({ schema, provider, session: pending("es"), reply: REPLY });
    const request = provider.calls[0]?.request as { system: string };
    expect(request.system).toContain("español");

    const english = new FakeProvider([{ toolInput: extraction() }]);
    await runTurn({ schema, provider: english, session: pending("en"), reply: REPLY });
    expect((english.calls[0]?.request as { system: string }).system).toContain("The interview language is English.");
  });

  it("says nothing was understood when the model found no answer", async () => {
    const provider = new FakeProvider([{ toolInput: extraction() }]);
    const outcome = await runTurn({ schema, provider, session: pending(), reply: "mm" });
    expect(outcome.ok && outcome.response).toMatchObject({ couldNotRead: false, understood: false });
  });

  it("rejects a value whose quote is not in the reply, so the model cannot invent an answer", async () => {
    const invented = { ...dishProposal, value: "Flan de la Tía", quote: "Flan de la Tía" };
    const provider = new FakeProvider([{ toolInput: extraction({ proposals: [invented] }) }]);
    const outcome = await runTurn({ schema, provider, session: pending(), reply: REPLY });
    if (!outcome.ok) throw new Error("expected a session");
    expect(resume(outcome.response.session, schema).fields[DISH]).toEqual({ status: "empty" });
    expect(outcome.response.understood).toBe(false);
  });

  it("reports malformed model output as couldNotRead, with the session unchanged except the reply", async () => {
    const provider = new FakeProvider([{ toolInput: { proposals: "nope" } }]);
    const outcome = await runTurn({ schema, provider, session: pending(), reply: REPLY });
    if (!outcome.ok) throw new Error("expected a session");
    expect(outcome.response).toMatchObject({ couldNotRead: true, understood: false });
    expect(resume(outcome.response.session, schema).fields[DISH]).toEqual({ status: "empty" });
  });

  it("treats a model that returns no tool call as couldNotRead, not as an outage", async () => {
    const provider = new FakeProvider([{ fail: "no-tool-call" }]);
    const outcome = await runTurn({ schema, provider, session: pending(), reply: REPLY });
    expect(outcome.ok && outcome.response.couldNotRead).toBe(true);
  });

  it("returns model-unavailable when the provider call fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const provider = new FakeProvider([{ fail: "provider-error" }]);
    const outcome = await runTurn({ schema, provider, session: pending(), reply: REPLY });
    expect(outcome).toMatchObject({ ok: false, error: { code: "model-unavailable" } });
  });

  it("refuses a session that is not valid, without echoing the reply", async () => {
    const provider = new FakeProvider([]);
    for (const session of ["not json", "{}", "[]"]) {
      const outcome = await runTurn({ schema, provider, session, reply: REPLY });
      expect(outcome).toMatchObject({ ok: false, error: { code: "invalid-session" } });
      expect(JSON.stringify(outcome)).not.toContain("Abuela");
    }
    expect(provider.calls).toHaveLength(0);
  });

  it("refuses a session saved under another schema", async () => {
    const raw = JSON.parse(readFileSync(new URL("../schema.json", import.meta.url), "utf8")) as Record<string, unknown>;
    const other = loadSchema({ ...raw, $id: "https://example.com/other.json" });
    const session = serialize(beginTurn(createSession(other, { language: "en" }), [DISH]));
    const outcome = await runTurn({ schema, provider: new FakeProvider([]), session, reply: REPLY });
    expect(outcome).toMatchObject({ ok: false, error: { code: "schema-mismatch" } });
  });

  it("needs a begun turn that has no reply yet", async () => {
    const none = serialize(createSession(schema, { language: "en" }));
    const replied = serialize(recordReply(beginTurn(createSession(schema, { language: "en" }), [DISH]), "hi"));
    for (const session of [none, replied]) {
      const outcome = await runTurn({ schema, provider: new FakeProvider([]), session, reply: REPLY });
      expect(outcome).toMatchObject({ ok: false, error: { code: "invalid-session" } });
    }
  });

  it("writes nothing to the console on success or on a bad session", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const provider = new FakeProvider([{ toolInput: extraction({ proposals: [dishProposal] }) }]);
    await runTurn({ schema, provider, session: pending(), reply: REPLY });
    await runTurn({ schema, provider: new FakeProvider([]), session: "not json", reply: REPLY });
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it("logs only a fixed label when the provider fails, never the reply or the provider detail", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const provider = new FakeProvider([{ fail: "provider-error" }]);
    await runTurn({ schema, provider, session: pending(), reply: REPLY });
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith("turn: provider error");
    expect(JSON.stringify(error.mock.calls)).not.toContain("Abuela");
  });
});

describe("parseTurnBody", () => {
  it("accepts a session string and a reply", () => {
    expect(parseTurnBody({ session: "{}", reply: " un puñito " })).toEqual({
      ok: true,
      session: "{}",
      reply: " un puñito ",
    });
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

describe("HTTP_STATUS", () => {
  it("maps every error code to a status, with 429 for both limits and 503 for a missing provider", () => {
    expect(HTTP_STATUS["rate-limited"]).toBe(429);
    expect(HTTP_STATUS["too-many-turns"]).toBe(429);
    expect(HTTP_STATUS["missing-credentials"]).toBe(503);
    expect(HTTP_STATUS["bad-request"]).toBe(400);
    expect(HTTP_STATUS["model-unavailable"]).toBe(502);
  });
});
