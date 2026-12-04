import { FakeProvider, beginTurn, createSession, createTurnGuard, recordReply, resume, serialize, type Session } from "@totophetbot/skeleton";
import { afterEach, describe, expect, it, vi } from "vitest";
import { API_ERROR_STATUS, MAX_REPLY_CHARS } from "../src/web/api.js";
import { checkRate, checkTurns, clientKey } from "../src/web/limits.js";
import { providerFromEnv } from "../src/web/provider.js";
import { devpostSchema, schemaForRepo } from "../src/web/schema.js";
import {
  EXTRACT_FRAMING,
  MAX_BODY_CHARS,
  failure,
  parseDraftBody,
  parseExtractBody,
  parseRepoBody,
  parseRulesParseBody,
  parseRulesReadBody,
  readJsonBody,
  runDraft,
  runExtract,
  runRepoRead,
  runRulesRead,
  success,
} from "../src/web/server.js";
import { REPO, fixtureFetch, loadFixture } from "./helpers/github-fixture.js";
import { REPO_URL, SOURCE, approvedSession, checkedSession, pinnedSchema } from "./helpers/web.js";

const schema = devpostSchema;
const NAME = "/projectName";
const REPLY = "It is called Lantern Guide";

const extraction = (over: Record<string, unknown> = {}) => ({ proposals: [], skips: [], unclear: [], confirms: [], ...over });
const nameProposal = { path: NAME, value: "Lantern Guide", quote: "Lantern Guide", origin: "reply", certainty: "stated" };

/** A session with a begun turn and no reply yet: what the browser posts. */
const pending = (base = createSession(schema, { language: "en" })): string => serialize(beginTurn(base, [NAME]));

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------- bodies

describe("readJsonBody", () => {
  const post = (body: string): Request => new Request("http://localhost/api", { method: "POST", body });

  it("reads JSON", async () => {
    expect(await readJsonBody(post(JSON.stringify({ a: 1 })))).toEqual({ ok: true, value: { a: 1 } });
  });

  it("rejects text that is not JSON, and a body that is too large, without echoing it", async () => {
    const notJson = await readJsonBody(post("{oops secret"));
    expect(notJson).toMatchObject({ ok: false, error: { code: "bad-request" } });
    expect(JSON.stringify(notJson)).not.toContain("secret");

    const large = await readJsonBody(post("x".repeat(MAX_BODY_CHARS + 1)));
    expect(large).toMatchObject({ ok: false, error: { code: "bad-request" } });
  });
});

describe("request body checks", () => {
  it("parseRepoBody needs a link", () => {
    expect(parseRepoBody({ repoUrl: "github.com/a/b" })).toEqual({ ok: true, value: { repoUrl: "github.com/a/b" } });
    for (const body of [null, [], {}, { repoUrl: 3 }, { repoUrl: "  " }, { repoUrl: "x".repeat(301) }]) {
      expect(parseRepoBody(body)).toMatchObject({ ok: false, error: { code: "bad-request" } });
    }
  });

  it("parseRulesReadBody needs exactly one of text and url", () => {
    expect(parseRulesReadBody({ text: "A rule" })).toEqual({ ok: true, value: { text: "A rule" } });
    expect(parseRulesReadBody({ url: "https://x.devpost.com/rules" })).toEqual({
      ok: true,
      value: { url: "https://x.devpost.com/rules" },
    });
    for (const body of [{}, { text: "" }, { url: " " }, { text: "a", url: "https://x.devpost.com" }, { text: 3 }, "x"]) {
      expect(parseRulesReadBody(body)).toMatchObject({ ok: false, error: { code: "bad-request" } });
    }
  });

  it("parseRulesParseBody needs a list of documents of a sane size", () => {
    const docs = [{ name: "rules", text: "A rule", extra: "dropped" }];
    expect(parseRulesParseBody({ documents: docs })).toEqual({
      ok: true,
      value: { documents: [{ name: "rules", text: "A rule" }] },
    });
    for (const body of [{}, { documents: [] }, { documents: [{ name: 1, text: "x" }] }, { documents: "x" }]) {
      expect(parseRulesParseBody(body)).toMatchObject({ ok: false, error: { code: "bad-request" } });
    }
    const huge = [{ name: "rules", text: "x".repeat(400_001) }];
    expect(parseRulesParseBody({ documents: huge })).toMatchObject({ ok: false });
  });

  it("parseExtractBody needs a session and a reply within the limit, and an optional repo link", () => {
    expect(parseExtractBody({ session: "{}", reply: "hi" })).toEqual({ ok: true, value: { session: "{}", reply: "hi" } });
    expect(parseExtractBody({ session: "{}", reply: "hi", repoUrl: "github.com/example/lantern-guide.git" })).toEqual({
      ok: true,
      value: { session: "{}", reply: "hi", repoUrl: REPO_URL },
    });
    expect(parseExtractBody({ session: "{}", reply: "hi", repoUrl: null })).toEqual({
      ok: true,
      value: { session: "{}", reply: "hi" },
    });
    const bad = [
      {},
      { session: "", reply: "hi" },
      { session: "{}", reply: "  " },
      { session: "{}", reply: "x".repeat(MAX_REPLY_CHARS + 1) },
      { session: "{}", reply: "hi", repoUrl: "https://gitlab.com/a/b" },
      { session: "{}", reply: "hi", repoUrl: 5 },
    ];
    for (const body of bad) expect(parseExtractBody(body)).toMatchObject({ ok: false, error: { code: "bad-request" } });
  });

  it("parseDraftBody needs a session and an optional repo link", () => {
    expect(parseDraftBody({ session: "{}" })).toEqual({ ok: true, value: { session: "{}" } });
    expect(parseDraftBody({ session: "{}", repoUrl: REPO_URL })).toEqual({ ok: true, value: { session: "{}", repoUrl: REPO_URL } });
    for (const body of [null, {}, { session: 3 }, { session: "{}", repoUrl: "nope" }]) {
      expect(parseDraftBody(body)).toMatchObject({ ok: false, error: { code: "bad-request" } });
    }
  });

  it("error messages never echo a value from the request", () => {
    const secret = "Sendero-secret-value";
    const results = [
      parseExtractBody({ session: secret, reply: " ", repoUrl: secret }),
      parseRepoBody({ repoUrl: secret.repeat(40) }),
      parseRulesReadBody({ text: secret, url: secret }),
      parseDraftBody({ session: 1, repoUrl: secret }),
    ];
    for (const result of results) expect(JSON.stringify(result)).not.toContain(secret);
  });
});

describe("responses", () => {
  it("failure uses the status of its code and is not cached", async () => {
    const response = failure({ code: "missing-credentials", message: "AWS credentials are not set" });
    expect(response.status).toBe(API_ERROR_STATUS["missing-credentials"]);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: { code: "missing-credentials", message: "AWS credentials are not set" } });
  });

  it("success is a 200 with the data, including a failed source read", async () => {
    const response = success({ ok: false, error: { kind: "not-found-or-private" } });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: false, error: { kind: "not-found-or-private" } });
  });
});

// ---------------------------------------------------------------- credentials

describe("the model provider comes from the environment only", () => {
  it("uses createProviderFromEnv: Anthropic by default, so a missing key is a clear error JSON", () => {
    for (const env of [{}, { MODEL_PROVIDER: "anthropic" }, { ANTHROPIC_API_KEY: "  " }]) {
      const result = providerFromEnv(env);
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.error.code).toBe("missing-credentials");
      expect(result.error.message).toContain("ANTHROPIC_API_KEY");
    }
    expect(API_ERROR_STATUS["missing-credentials"]).toBe(503);
  });

  it("builds the Anthropic provider when the key is set, and never echoes the key", () => {
    const ready = providerFromEnv({ ANTHROPIC_API_KEY: "sk-secret-value" });
    expect(ready.ok).toBe(true);
    if (ready.ok) expect(typeof ready.provider.callTool).toBe("function");
    expect(JSON.stringify(providerFromEnv({}))).not.toContain("sk-secret-value");
  });

  it("builds the Bedrock provider with MODEL_PROVIDER=bedrock, and checks no AWS credentials itself", () => {
    const ready = providerFromEnv({ MODEL_PROVIDER: "bedrock", AWS_REGION: "eu-west-1" });
    expect(ready.ok).toBe(true);
    if (ready.ok) expect(typeof ready.provider.complete).toBe("function");
  });

  it("answers an unknown MODEL_PROVIDER with an internal error that names the variable", () => {
    const result = providerFromEnv({ MODEL_PROVIDER: "nope" });
    expect(result).toMatchObject({ ok: false, error: { code: "internal" } });
    if (!result.ok) expect(result.error.message).toContain("MODEL_PROVIDER");
  });
});

// ---------------------------------------------------------------- limits

describe("the turn guard on the model routes", () => {
  const request = (ip?: string): Request =>
    new Request("http://localhost/api", { method: "POST", headers: ip === undefined ? {} : { "x-forwarded-for": ip } });

  it("takes the client from the first x-forwarded-for address", () => {
    expect(clientKey(request("203.0.113.5, 10.0.0.1"))).toBe("203.0.113.5");
    expect(clientKey(request())).toBe("unknown");
  });

  it("lets requests through up to the limit, then answers 429 with Retry-After", async () => {
    const small = createTurnGuard({ ratePerMinute: 2, maxTurnsPerSession: 5, now: () => 1_000 });
    expect(checkRate(request("1.1.1.1"), small)).toBeNull();
    expect(checkRate(request("1.1.1.1"), small)).toBeNull();
    const blocked = checkRate(request("1.1.1.1"), small);
    expect(blocked?.status).toBe(429);
    expect(Number(blocked?.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await blocked?.json()).toMatchObject({ error: { code: "rate-limited" } });
    // Another client has its own count.
    expect(checkRate(request("2.2.2.2"), small)).toBeNull();
  });

  it("limits the turns of a session, counted from the session itself", async () => {
    const small = createTurnGuard({ ratePerMinute: 100, maxTurnsPerSession: 1 });
    const one = beginTurn(createSession(schema, { language: "en" }), [NAME]);
    const two = beginTurn(recordReply(one, "Lantern Guide"), [NAME]);
    expect(checkTurns(serialize(one), schema, small)).toBeNull();
    const blocked = checkTurns(serialize(two), schema, small);
    expect(blocked?.status).toBe(429);
    expect(await blocked?.json()).toMatchObject({ error: { code: "too-many-turns" } });
  });

  it("leaves a session it cannot read to the route, which answers invalid-session", () => {
    expect(checkTurns("not json", schema, createTurnGuard({ maxTurnsPerSession: 1 }))).toBeNull();
  });
});

// ---------------------------------------------------------------- sources

describe("runRepoRead", () => {
  it("reads a public repo through the fetch it is given", async () => {
    const { fetchFn, unmapped } = fixtureFetch(loadFixture());
    const result = await runRepoRead("https://github.com/example/totophetbot", fetchFn);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.facts.ref.url).toBe("https://github.com/example/totophetbot");
      expect(result.value.documents.some((d) => /^readme/i.test(d.name))).toBe(true);
    }
    expect(unmapped).toEqual([]);
  });

  it("returns a bad link as data and makes no request", async () => {
    const { fetchFn, calls } = fixtureFetch(loadFixture());
    expect(await runRepoRead("not a link", fetchFn)).toEqual({ ok: false, error: { kind: "bad-url" } });
    expect(calls).toEqual([]);
  });

  it("returns a private or missing repo as data", async () => {
    const fixture = loadFixture();
    fixture[REPO] = { status: 404 };
    const { fetchFn } = fixtureFetch(fixture);
    expect(await runRepoRead("https://github.com/example/totophetbot", fetchFn)).toEqual({
      ok: false,
      error: { kind: "not-found-or-private" },
    });
  });
});

describe("runRulesRead", () => {
  const neverFetch = vi.fn(async () => new Response("no", { status: 500 })) as unknown as typeof fetch;

  it("splits pasted text into sections without fetching", async () => {
    const result = await runRulesRead({ text: "## Eligibility\nAnyone may enter.\n\n## Prizes\nA trophy." }, neverFetch);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.documents.map((d) => d.name)).toEqual(["rules: Eligibility", "rules: Prizes"]);
    expect(neverFetch).not.toHaveBeenCalled();
  });

  it("treats text with no body as a source failure", async () => {
    expect(await runRulesRead({ text: "## Only a heading" }, neverFetch)).toEqual({ ok: false, error: { kind: "network" } });
  });

  it("fetches only https pages on devpost.com", async () => {
    for (const url of ["https://example.com/rules", "http://x.devpost.com/rules", "https://devpost.com.evil.example/rules", "file:///etc/passwd"]) {
      expect(await runRulesRead({ url }, neverFetch), url).toEqual({ ok: false, error: { kind: "bad-url" } });
    }
    expect(neverFetch).not.toHaveBeenCalled();
  });

  it("reads a rules page on devpost.com", async () => {
    const html = "<html><body><h2>Eligibility</h2><p>Anyone may enter.</p></body></html>";
    const fetchFn = (async () =>
      new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } })) as unknown as typeof fetch;
    const result = await runRulesRead({ url: "https://kiroween.devpost.com/rules" }, fetchFn);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.documents[0]?.text).toContain("Anyone may enter.");
  });
});

// ---------------------------------------------------------------- extract

describe("runExtract", () => {
  it("stores the reply, runs the skeleton extractor, and returns the new session", async () => {
    const provider = new FakeProvider([{ toolInput: extraction({ proposals: [nameProposal] }) }]);
    const outcome = await runExtract({ schema, provider, session: pending(), reply: REPLY });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.response).toMatchObject({ couldNotRead: false, understood: true });
    const session = resume(outcome.response.session, schema);
    expect(session.fields[NAME]).toMatchObject({ status: "confirmed", value: "Lantern Guide" });
    expect(session.turns[0]?.reply).toBe(REPLY);
    expect(provider.calls).toHaveLength(1);
  });

  it("puts the app framing before the skeleton instructions, and says the rules are not answers", async () => {
    const provider = new FakeProvider([{ toolInput: extraction() }]);
    await runExtract({ schema, provider, session: pending(), reply: REPLY });
    const request = provider.calls[0]?.request as { system: string };
    expect(request.system.startsWith(EXTRACT_FRAMING)).toBe(true);
    expect(request.system).toContain("record_extraction");
    expect(EXTRACT_FRAMING).toContain("never propose an answer from the rules");
  });

  it("tells the model the start date is YYYY-MM-DD and the links are full URLs", async () => {
    const provider = new FakeProvider([{ toolInput: extraction() }]);
    await runExtract({ schema, provider, session: pending(), reply: REPLY });
    const request = provider.calls[0]?.request as { system: string; messages: { content: string }[] };
    const message = request.messages[0]?.content ?? "";
    expect(message).toContain("- /startDate: a date as YYYY-MM-DD");
    expect(message).toContain("- /demoUrl: a full URL with its scheme");
    expect(request.system).toContain("convert the person's words to that format");
  });

  it("rejects a value whose quote is not in the reply, so the model cannot invent an answer", async () => {
    const invented = { ...nameProposal, value: "Invented", quote: "Invented" };
    const provider = new FakeProvider([{ toolInput: extraction({ proposals: [invented] }) }]);
    const outcome = await runExtract({ schema, provider, session: pending(), reply: REPLY });
    if (!outcome.ok) throw new Error("expected a session");
    expect(resume(outcome.response.session, schema).fields[NAME]).toEqual({ status: "empty" });
    expect(outcome.response.understood).toBe(false);
  });

  it("keeps a repo URL that is not the repo that was read out of the record (R2.3)", async () => {
    const pinned = pinnedSchema();
    const other = "https://github.com/someone/else";
    const proposal = { path: "/repoUrl", value: other, quote: other, origin: "reply", certainty: "stated" };
    const provider = new FakeProvider([{ toolInput: extraction({ proposals: [proposal] }) }]);
    const base = beginTurn(createSession(pinned, { language: "en" }), ["/repoUrl"]);
    const outcome = await runExtract({ schema: pinned, provider, session: serialize(base), reply: other });
    if (!outcome.ok) throw new Error("expected a session");
    const session = resume(outcome.response.session, pinned);
    expect(session.fields["/repoUrl"]).toEqual({ status: "empty" });
    expect(session.invalid["/repoUrl"]).toBe("value");
    expect(outcome.response.understood).toBe(false);
  });

  it("accepts the repo URL that matches", async () => {
    const pinned = schemaForRepo(REPO_URL);
    const proposal = { path: "/repoUrl", value: REPO_URL, quote: REPO_URL, origin: "reply", certainty: "stated" };
    const provider = new FakeProvider([{ toolInput: extraction({ proposals: [proposal] }) }]);
    const base = beginTurn(createSession(pinned, { language: "en" }), ["/repoUrl"]);
    const outcome = await runExtract({ schema: pinned, provider, session: serialize(base), reply: REPLY + " " + REPO_URL });
    if (!outcome.ok) throw new Error("expected a session");
    expect(resume(outcome.response.session, pinned).fields["/repoUrl"]).toMatchObject({ status: "confirmed", value: REPO_URL });
  });

  it("reports malformed model output as couldNotRead, and no tool call the same way", async () => {
    for (const entry of [{ toolInput: { proposals: "nope" } }, { fail: "no-tool-call" as const }]) {
      const outcome = await runExtract({ schema, provider: new FakeProvider([entry]), session: pending(), reply: REPLY });
      expect(outcome.ok && outcome.response).toMatchObject({ couldNotRead: true, understood: false });
    }
  });

  it("returns model-unavailable when the provider call fails", async () => {
    const provider = new FakeProvider([{ fail: "provider-error" }]);
    expect(await runExtract({ schema, provider, session: pending(), reply: REPLY })).toMatchObject({
      ok: false,
      error: { code: "model-unavailable" },
    });
  });

  it("returns internal, not a crash, when the provider throws", async () => {
    const outcome = await runExtract({ schema, provider: new FakeProvider([]), session: pending(), reply: REPLY });
    expect(outcome).toMatchObject({ ok: false, error: { code: "internal" } });
  });

  it("refuses a session that is not valid, without echoing the reply", async () => {
    const provider = new FakeProvider([]);
    for (const session of ["not json", "{}", "[]"]) {
      const outcome = await runExtract({ schema, provider, session, reply: REPLY });
      expect(outcome).toMatchObject({ ok: false, error: { code: "invalid-session" } });
      expect(JSON.stringify(outcome)).not.toContain("Lantern");
    }
    expect(provider.calls).toHaveLength(0);
  });

  it("refuses a session made for another schema", async () => {
    const outcome = await runExtract({ schema, provider: new FakeProvider([]), session: pending(createSession(pinnedSchema(), { language: "en" })), reply: REPLY });
    expect(outcome).toMatchObject({ ok: false, error: { code: "schema-mismatch" } });
  });

  it("needs a begun turn that has no reply yet", async () => {
    const none = serialize(createSession(schema, { language: "en" }));
    const replied = serialize(recordReply(beginTurn(createSession(schema, { language: "en" }), [NAME]), "hi"));
    for (const session of [none, replied]) {
      const outcome = await runExtract({ schema, provider: new FakeProvider([]), session, reply: REPLY });
      expect(outcome).toMatchObject({ ok: false, error: { code: "invalid-session" } });
    }
  });

  it("writes nothing to the console", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const provider = new FakeProvider([{ toolInput: extraction({ proposals: [nameProposal] }) }]);
    await runExtract({ schema, provider, session: pending(), reply: REPLY });
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------- draft

describe("runDraft", () => {
  const EM = "\u2014";

  it("writes the draft from an approved session, and removes em dashes in code", async () => {
    const session = approvedSession();
    const provider = new FakeProvider([{ text: `  Inspiration\nWe got lost ${EM} on a trail after dark.  ` }]);
    const outcome = await runDraft({ schema, provider, session: serialize(session) });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.draft.text).toBe("Inspiration\nWe got lost, on a trail after dark.");
    expect(outcome.draft.recordHash).toBe(session.approval?.hash);
    // The model got the approved record in its prompt.
    const request = provider.calls[0]?.request as { system: string; messages: { content: string }[] };
    expect(request.messages[0]?.content).toContain("Lantern Guide");
  });

  it("refuses a session that is not approved, and never calls the model (R4.1)", async () => {
    const provider = new FakeProvider([]);
    const outcome = await runDraft({ schema, provider, session: serialize(checkedSession()) });
    expect(outcome).toMatchObject({ ok: false, error: { code: "not-approved" } });
    expect(provider.calls).toHaveLength(0);
  });

  it("refuses a session whose record changed after approval", async () => {
    const approved = approvedSession();
    const tampered: Session = {
      ...approved,
      fields: { ...approved.fields, "/tagline": { status: "confirmed", value: "Changed after approval", source: SOURCE } },
    };
    const provider = new FakeProvider([]);
    expect(await runDraft({ schema, provider, session: serialize(tampered) })).toMatchObject({
      ok: false,
      error: { code: "not-approved" },
    });
    expect(provider.calls).toHaveLength(0);
  });

  it("refuses a session that is not valid, or made for another schema", async () => {
    const provider = new FakeProvider([]);
    expect(await runDraft({ schema, provider, session: "not json" })).toMatchObject({ ok: false, error: { code: "invalid-session" } });
    const other = serialize(approvedSession(pinnedSchema()));
    expect(await runDraft({ schema, provider, session: other })).toMatchObject({ ok: false, error: { code: "schema-mismatch" } });
  });

  it("writes the draft for a session made for a repo", async () => {
    const pinned = pinnedSchema();
    const provider = new FakeProvider([{ text: "Inspiration\nWe got lost." }]);
    const outcome = await runDraft({ schema: pinned, provider, session: serialize(approvedSession(pinned)) });
    expect(outcome.ok).toBe(true);
  });

  it("returns model-unavailable when the model fails or returns no text", async () => {
    const session = serialize(approvedSession());
    expect(await runDraft({ schema, provider: new FakeProvider([]), session })).toMatchObject({
      ok: false,
      error: { code: "model-unavailable" },
    });
    expect(await runDraft({ schema, provider: new FakeProvider([{ text: "   " }]), session })).toMatchObject({
      ok: false,
      error: { code: "model-unavailable" },
    });
  });
});
