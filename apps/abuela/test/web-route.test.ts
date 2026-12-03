import { beginTurn, createSession, recordReply, serialize } from "@totophetbot/skeleton";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { schema } from "./helpers/approved.js";

// The route is exercised as a plain function: a Request in, a Response out. No server, no
// network, and no model: every case here is decided before a provider is called. The provider
// variables are blanked, so `createProviderFromEnv` fails the same way on every machine.

const REPLY = "Se llama arroz con leche de la Abuela Lola";
const DISH = "/recipe/dishName";

type Route = typeof import("../app/api/turn/route.js");

/** Import the route fresh, so its turn guard reads the env set by the test. */
async function loadRoute(env: Record<string, string>): Promise<Route> {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  return import("../app/api/turn/route.js");
}

function post(body: unknown, ip: string): Request {
  return new Request("http://localhost/api/turn", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const pending = () => serialize(beginTurn(createSession(schema, { language: "es" }), [DISH]));

let consoleSpies: MockInstance[];

beforeEach(() => {
  vi.stubEnv("MODEL_PROVIDER", "");
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
    vi.spyOn(console, m).mockImplementation(() => {}),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/turn", () => {
  it("answers a body that is not JSON with 400 bad-request", async () => {
    const { POST } = await loadRoute({});
    const response = await POST(post("not json", "10.0.0.1"));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "bad-request" } });
  });

  it("answers a body of the wrong shape with 400 bad-request", async () => {
    const { POST } = await loadRoute({});
    const response = await POST(post({ session: "{}" }, "10.0.0.2"));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "bad-request" } });
  });

  it("answers 503 missing-credentials when no provider is configured, and keeps the reply out of it", async () => {
    const { POST } = await loadRoute({});
    const response = await POST(post({ session: pending(), reply: REPLY }, "10.0.0.3"));
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const text = await response.text();
    expect(JSON.parse(text)).toMatchObject({ error: { code: "missing-credentials" } });
    expect(text).not.toContain("Abuela");
    // Nothing about the request reached a log.
    for (const spy of consoleSpies) expect(spy).not.toHaveBeenCalled();
  });

  it("rate limits each client IP at RATE_LIMIT_PER_MINUTE and answers 429 with Retry-After", async () => {
    const { POST } = await loadRoute({ RATE_LIMIT_PER_MINUTE: "2" });
    const statuses: number[] = [];
    for (let i = 0; i < 3; i++) statuses.push((await POST(post("not json", "10.0.0.4"))).status);
    expect(statuses).toEqual([400, 400, 429]);

    const limited = await POST(post("not json", "10.0.0.4"));
    expect(limited.status).toBe(429);
    expect(await limited.json()).toMatchObject({ error: { code: "rate-limited" } });
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);

    // Another client is not affected.
    expect((await POST(post("not json", "10.0.0.5"))).status).toBe(400);
  });

  it("refuses a session that is longer than MAX_TURNS with 429 too-many-turns", async () => {
    const { POST } = await loadRoute({ MAX_TURNS: "1" });
    const first = recordReply(beginTurn(createSession(schema, { language: "es" }), [DISH]), "uno");
    const second = serialize(beginTurn(first, [DISH]));
    const response = await POST(post({ session: second, reply: REPLY }, "10.0.0.6"));
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({ error: { code: "too-many-turns" } });
  });

  it("lets a session of exactly MAX_TURNS turns through to the provider step", async () => {
    const { POST } = await loadRoute({ MAX_TURNS: "1" });
    // One turn is within the limit, so the answer is the provider error, not a turn limit.
    const response = await POST(post({ session: pending(), reply: REPLY }, "10.0.0.7"));
    expect(response.status).toBe(503);
  });
});
