import { readFileSync } from "node:fs";
import { FakeProvider, beginTurn, createSession, loadSchema, resume, serialize, recordReply } from "@totophetbot/skeleton";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HTTP_STATUS,
  MAX_REPLY_CHARS,
  MAX_SESSION_CHARS,
  awsConfigFromEnv,
  parseTurnBody,
  runTurn,
} from "../src/web/turn.js";
import { schema } from "./helpers/approved.js";

const NAME = "/operator/businessName";
const REPLY = "Se llama Sendero Verde Tours";

const extraction = (over: Record<string, unknown> = {}) => ({ proposals: [], skips: [], unclear: [], confirms: [], ...over });
const nameProposal = {
  path: NAME,
  value: "Sendero Verde Tours",
  quote: "Sendero Verde Tours",
  origin: "reply",
  certainty: "stated",
};

/** A session with a begun turn and no reply yet: what the browser posts. */
const pending = (language = "es") => serialize(beginTurn(createSession(schema, { language }), [NAME]));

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
    expect(session.fields[NAME]).toMatchObject({ status: "confirmed", value: "Sendero Verde Tours" });
    expect(session.turns).toHaveLength(1);
    expect(session.turns[0]?.reply).toBe(REPLY);
    expect(provider.calls).toHaveLength(1);
  });

  it("adds the app prompt in the session language to the model call", async () => {
    const provider = new FakeProvider([{ toolInput: extraction() }]);
    await runTurn({ schema, provider, session: pending("es"), reply: REPLY });
    const request = provider.calls[0]?.request as { system: string };
    expect(request.system).toContain("español");
  });

  it("says nothing was understood when the model found no answer", async () => {
    const provider = new FakeProvider([{ toolInput: extraction() }]);
    const outcome = await runTurn({ schema, provider, session: pending(), reply: "mm" });
    expect(outcome.ok && outcome.response).toMatchObject({ couldNotRead: false, understood: false });
  });

  it("rejects a value whose quote is not in the reply, so the model cannot invent an answer", async () => {
    const invented = { ...nameProposal, value: "Invented Tours", quote: "Invented Tours" };
    const provider = new FakeProvider([{ toolInput: extraction({ proposals: [invented] }) }]);
    const outcome = await runTurn({ schema, provider, session: pending(), reply: REPLY });
    if (!outcome.ok) throw new Error("expected a session");
    expect(resume(outcome.response.session, schema).fields[NAME]).toEqual({ status: "empty" });
    expect(outcome.response.understood).toBe(false);
  });

  it("reports malformed model output as couldNotRead, with the session unchanged except the reply", async () => {
    const provider = new FakeProvider([{ toolInput: { proposals: "nope" } }]);
    const outcome = await runTurn({ schema, provider, session: pending(), reply: REPLY });
    if (!outcome.ok) throw new Error("expected a session");
    expect(outcome.response).toMatchObject({ couldNotRead: true, understood: false });
    expect(resume(outcome.response.session, schema).fields[NAME]).toEqual({ status: "empty" });
  });

  it("treats a model that returns no tool call as couldNotRead, not as an outage", async () => {
    const provider = new FakeProvider([{ fail: "no-tool-call" }]);
    const outcome = await runTurn({ schema, provider, session: pending(), reply: REPLY });
    expect(outcome.ok && outcome.response.couldNotRead).toBe(true);
  });

  it("returns model-unavailable when the provider call fails", async () => {
    const provider = new FakeProvider([{ fail: "provider-error" }]);
    const outcome = await runTurn({ schema, provider, session: pending(), reply: REPLY });
    expect(outcome).toMatchObject({ ok: false, error: { code: "model-unavailable" } });
  });

  it("refuses a session that is not valid, without echoing the reply", async () => {
    const provider = new FakeProvider([]);
    for (const session of ["not json", "{}", "[]"]) {
      const outcome = await runTurn({ schema, provider, session, reply: REPLY });
      expect(outcome).toMatchObject({ ok: false, error: { code: "invalid-session" } });
      expect(JSON.stringify(outcome)).not.toContain("Sendero");
    }
    expect(provider.calls).toHaveLength(0);
  });

  it("refuses a session saved under another schema", async () => {
    const raw = JSON.parse(readFileSync(new URL("../schema.json", import.meta.url), "utf8")) as Record<string, unknown>;
    const other = loadSchema({ ...raw, $id: "https://example.com/other.json" });
    const session = serialize(beginTurn(createSession(other, { language: "en" }), [NAME]));
    const outcome = await runTurn({ schema, provider: new FakeProvider([]), session, reply: REPLY });
    expect(outcome).toMatchObject({ ok: false, error: { code: "schema-mismatch" } });
  });

  it("needs a begun turn that has no reply yet", async () => {
    const none = serialize(createSession(schema, { language: "en" }));
    const replied = serialize(recordReply(beginTurn(createSession(schema, { language: "en" }), [NAME]), "hi"));
    for (const session of [none, replied]) {
      const outcome = await runTurn({ schema, provider: new FakeProvider([]), session, reply: REPLY });
      expect(outcome).toMatchObject({ ok: false, error: { code: "invalid-session" } });
    }
  });

  it("writes nothing to the console", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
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

describe("awsConfigFromEnv", () => {
  it("returns a clear missing-credentials error when nothing is set", () => {
    const result = awsConfigFromEnv({});
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("missing-credentials");
    expect(result.error.message).toContain("AWS_ACCESS_KEY_ID");
    expect(result.error.message).toContain("AWS_SECRET_ACCESS_KEY");
    expect(HTTP_STATUS[result.error.code]).toBe(503);
  });

  it("is missing when only one half of the key pair is set, or the values are blank", () => {
    expect(awsConfigFromEnv({ AWS_ACCESS_KEY_ID: "AKIAEXAMPLE" }).ok).toBe(false);
    expect(awsConfigFromEnv({ AWS_SECRET_ACCESS_KEY: "secret" }).ok).toBe(false);
    expect(awsConfigFromEnv({ AWS_ACCESS_KEY_ID: " ", AWS_SECRET_ACCESS_KEY: "" }).ok).toBe(false);
  });

  it("accepts a key pair, or a Bedrock API key", () => {
    expect(awsConfigFromEnv({ AWS_ACCESS_KEY_ID: "AKIAEXAMPLE", AWS_SECRET_ACCESS_KEY: "secret" }).ok).toBe(true);
    expect(awsConfigFromEnv({ AWS_BEARER_TOKEN_BEDROCK: "token" }).ok).toBe(true);
  });

  it("reads the region from the environment only, and leaves the default to the provider", () => {
    const keys = { AWS_ACCESS_KEY_ID: "AKIAEXAMPLE", AWS_SECRET_ACCESS_KEY: "secret" };
    expect(awsConfigFromEnv({ ...keys })).toEqual({ ok: true, region: undefined });
    expect(awsConfigFromEnv({ ...keys, AWS_DEFAULT_REGION: "us-west-2" })).toEqual({ ok: true, region: "us-west-2" });
    expect(awsConfigFromEnv({ ...keys, AWS_REGION: "eu-west-1", AWS_DEFAULT_REGION: "us-west-2" })).toEqual({
      ok: true,
      region: "eu-west-1",
    });
    expect(awsConfigFromEnv({ ...keys, AWS_REGION: "  " })).toEqual({ ok: true, region: undefined });
  });

  it("never puts a secret in its error message", () => {
    const result = awsConfigFromEnv({ AWS_ACCESS_KEY_ID: "AKIASECRETVALUE" });
    expect(JSON.stringify(result)).not.toContain("AKIASECRETVALUE");
  });
});
