import { describe, expect, it } from "vitest";
import {
  ROUTES,
  postDraft,
  postExtract,
  postRepoRead,
  postRulesParse,
  postRulesRead,
  readDraftResponse,
  readExtractResponse,
  readSourceResult,
  type FetchLike,
} from "../src/web/api.js";
import type { Requirement } from "../src/checklist/index.js";
import { REPO_READ } from "./helpers/web.js";

const respond = (json: unknown): FetchLike => async () => ({ json: async () => json });

const REQUIREMENT: Requirement = {
  id: "r1",
  text: "The repo is public.",
  quote: "A public repository",
  document: "rules",
  check: { type: "repoFact", fact: "isPublic" },
};

describe("postRepoRead", () => {
  it("posts JSON to the repo route and returns the facts and documents", async () => {
    let seen: { url: string; init: Parameters<FetchLike>[1] } | undefined;
    const fetchFn: FetchLike = async (url, init) => {
      seen = { url, init };
      return { json: async () => ({ ok: true, value: REPO_READ }) };
    };
    const result = await postRepoRead(fetchFn, "https://github.com/example/lantern-guide");
    expect(result).toEqual({ ok: true, value: { ok: true, value: REPO_READ } });
    expect(seen?.url).toBe(ROUTES.githubRead);
    expect(seen?.init.method).toBe("POST");
    expect(seen?.init.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(seen?.init.body ?? "{}")).toEqual({ repoUrl: "https://github.com/example/lantern-guide" });
  });

  it("passes a failed source read through as data, not as an error", async () => {
    const result = await postRepoRead(respond({ ok: false, error: { kind: "not-found-or-private" } }), "x");
    expect(result).toEqual({ ok: true, value: { ok: false, error: { kind: "not-found-or-private" } } });
  });

  it("keeps the retry time of a rate limit", async () => {
    const error = { kind: "rate-limited", retryAfter: "2026-12-01T21:05:00.000Z" };
    const result = await postRepoRead(respond({ ok: false, error }), "x");
    expect(result).toEqual({ ok: true, value: { ok: false, error } });
  });

  it("returns the error code a route sent", async () => {
    const result = await postRepoRead(respond({ error: { code: "bad-request", message: "no" } }), "x");
    expect(result).toEqual({ ok: false, code: "bad-request" });
  });

  it("treats a reply that has the wrong shape as internal", async () => {
    for (const json of [null, "x", [], {}, { ok: true }, { ok: true, value: { facts: 1 } }, { ok: false, error: { kind: "nope" } }]) {
      expect(await postRepoRead(respond(json), "x"), JSON.stringify(json)).toEqual({ ok: false, code: "internal" });
    }
  });
});

describe("postRulesRead", () => {
  it("sends text or a link and reads the documents", async () => {
    const bodies: unknown[] = [];
    const fetchFn: FetchLike = async (_url, init) => {
      bodies.push(JSON.parse(init.body));
      return { json: async () => ({ ok: true, value: { documents: [{ name: "rules", text: "A rule" }] } }) };
    };
    const fromText = await postRulesRead(fetchFn, { text: "A rule" });
    const fromUrl = await postRulesRead(fetchFn, { url: "https://example.devpost.com/rules" });
    const expected = { ok: true, value: { ok: true, value: { documents: [{ name: "rules", text: "A rule" }] } } };
    expect(fromText).toEqual(expected);
    expect(fromUrl).toEqual(expected);
    expect(bodies).toEqual([{ text: "A rule" }, { url: "https://example.devpost.com/rules" }]);
  });

  it("reports a source failure as data", async () => {
    const result = await postRulesRead(respond({ ok: false, error: { kind: "bad-url" } }), { url: "https://x.example" });
    expect(result).toEqual({ ok: true, value: { ok: false, error: { kind: "bad-url" } } });
  });
});

describe("postRulesParse", () => {
  it("returns the requirements", async () => {
    const result = await postRulesParse(respond({ ok: true, requirements: [REQUIREMENT] }), [{ name: "rules", text: "x" }]);
    expect(result).toEqual({ ok: true, value: [REQUIREMENT] });
  });

  it("returns null when the model reply was not usable", async () => {
    expect(await postRulesParse(respond({ ok: false }), [])).toEqual({ ok: true, value: null });
  });

  it("rejects requirements that have the wrong shape, and passes route errors on", async () => {
    expect(await postRulesParse(respond({ ok: true, requirements: [{ id: 1 }] }), [])).toEqual({
      ok: false,
      code: "internal",
    });
    const missing = respond({ error: { code: "missing-credentials", message: "AWS credentials are not set" } });
    expect(await postRulesParse(missing, [])).toEqual({ ok: false, code: "missing-credentials" });
  });
});

describe("postExtract and postDraft", () => {
  it("posts the session, the reply and the repo link", async () => {
    let body: unknown;
    const fetchFn: FetchLike = async (url, init) => {
      expect(url).toBe(ROUTES.extract);
      body = JSON.parse(init.body);
      return { json: async () => ({ session: "S", couldNotRead: false, understood: true }) };
    };
    const result = await postExtract(fetchFn, { session: "{}", reply: "hello", repoUrl: "https://github.com/a/b" });
    expect(result).toEqual({ ok: true, value: { session: "S", couldNotRead: false, understood: true } });
    expect(body).toEqual({ session: "{}", reply: "hello", repoUrl: "https://github.com/a/b" });
  });

  it("posts the session and reads the draft", async () => {
    const fetchFn: FetchLike = async (url) => {
      expect(url).toBe(ROUTES.draft);
      return { json: async () => ({ draft: { text: "A story", recordHash: "h" } }) };
    };
    expect(await postDraft(fetchFn, { session: "{}" })).toEqual({ ok: true, value: { text: "A story", recordHash: "h" } });
  });

  it("reports a network failure, and a reply that is not JSON as internal", async () => {
    const down: FetchLike = async () => {
      throw new TypeError("Failed to fetch");
    };
    const notJson: FetchLike = async () => ({
      json: async () => {
        throw new SyntaxError("Unexpected token <");
      },
    });
    expect(await postExtract(down, { session: "{}", reply: "x" })).toEqual({ ok: false, code: "network" });
    expect(await postDraft(notJson, { session: "{}" })).toEqual({ ok: false, code: "internal" });
  });

  it("maps every route error code, and an unknown code to internal", async () => {
    for (const code of ["bad-request", "invalid-session", "schema-mismatch", "not-approved", "missing-credentials", "model-unavailable", "rate-limited", "too-many-turns", "internal"]) {
      expect(await postDraft(respond({ error: { code, message: "m" } }), { session: "{}" })).toEqual({ ok: false, code });
    }
    expect(await postDraft(respond({ error: { code: "weird", message: "m" } }), { session: "{}" })).toEqual({
      ok: false,
      code: "internal",
    });
  });
});

describe("response readers", () => {
  it("defaults the extract flags to false", () => {
    expect(readExtractResponse({ session: "S" })).toEqual({ session: "S", couldNotRead: false, understood: false });
    expect(readExtractResponse({ session: 3 })).toBeUndefined();
  });

  it("needs both draft fields", () => {
    expect(readDraftResponse({ draft: { text: "t" } })).toBeUndefined();
    expect(readDraftResponse({})).toBeUndefined();
  });

  it("reads a source result with a custom value reader", () => {
    expect(readSourceResult({ ok: true, value: 3 }, (v) => (typeof v === "number" ? v : undefined))).toEqual({ ok: true, value: 3 });
    expect(readSourceResult({ ok: true, value: "x" }, (v) => (typeof v === "number" ? v : undefined))).toBeUndefined();
  });
});
