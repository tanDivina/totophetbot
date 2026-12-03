import { describe, expect, it } from "vitest";
import { TURN_ENDPOINT, postTurn, readTurnResult, type FetchLike } from "../src/web/api.js";

const BODY = { session: "{}", reply: "un puñito" };
const respond = (json: unknown): FetchLike => async () => ({ json: async () => json });

describe("postTurn", () => {
  it("posts JSON to the turn route and returns the new session", async () => {
    let seen: { url: string; init: Parameters<FetchLike>[1] } | undefined;
    const fetchFn: FetchLike = async (url, init) => {
      seen = { url, init };
      return { json: async () => ({ session: "S", couldNotRead: false, understood: true }) };
    };
    const result = await postTurn(fetchFn, BODY);

    expect(result).toEqual({ ok: true, response: { session: "S", couldNotRead: false, understood: true } });
    expect(seen?.url).toBe(TURN_ENDPOINT);
    expect(seen?.init.method).toBe("POST");
    expect(seen?.init.headers["Content-Type"]).toBe("application/json");
    // Exactly the session and the reply leave the browser, and the reply keeps its ñ.
    expect(JSON.parse(seen?.init.body ?? "{}")).toEqual(BODY);
  });

  it("returns the error code the route sent", async () => {
    const result = await postTurn(
      respond({ error: { code: "missing-credentials", message: "ANTHROPIC_API_KEY is not set." } }),
      BODY,
    );
    expect(result).toEqual({ ok: false, code: "missing-credentials" });
  });

  it("knows the two limit codes the route sends with status 429", async () => {
    for (const code of ["rate-limited", "too-many-turns"]) {
      expect(await postTurn(respond({ error: { code, message: "x" } }), BODY)).toEqual({ ok: false, code });
    }
  });

  it("reports a network failure", async () => {
    const result = await postTurn(async () => {
      throw new TypeError("Failed to fetch");
    }, BODY);
    expect(result).toEqual({ ok: false, code: "network" });
  });

  it("reports a response that is not JSON as an internal error", async () => {
    const result = await postTurn(
      async () => ({
        json: async () => {
          throw new SyntaxError("Unexpected token <");
        },
      }),
      BODY,
    );
    expect(result).toEqual({ ok: false, code: "internal" });
  });
});

describe("readTurnResult", () => {
  it("defaults the flags to false when the route leaves them out", () => {
    expect(readTurnResult({ session: "S" })).toEqual({
      ok: true,
      response: { session: "S", couldNotRead: false, understood: false },
    });
  });

  it("treats an unknown shape or an unknown error code as internal", () => {
    for (const json of [null, "x", [], {}, { session: 3 }, { error: {} }, { error: { code: "nope" } }]) {
      expect(readTurnResult(json)).toEqual({ ok: false, code: "internal" });
    }
  });
});
