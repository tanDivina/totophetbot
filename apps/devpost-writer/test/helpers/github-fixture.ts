import { readFileSync } from "node:fs";

// A fetch stand-in for the GitHub API. Responses come from JSON fixtures keyed by
// "<path>?<query>" (the URL without https://api.github.com). No network is touched.

export interface FixtureResponse {
  /** HTTP status. `0` makes the fetch call reject, like a dropped connection. */
  status: number;
  headers?: Record<string, string>;
  /** A string is sent as-is (raw file text). Anything else is sent as JSON. */
  body?: unknown;
}

export type Fixture = Record<string, FixtureResponse>;

export const REPO = "/repos/example/totophetbot";
export const KIRO_TREE = `${REPO}/git/trees/1234567890123456789012345678901234567890?recursive=1`;

/** A fresh copy of the recorded fixture, safe to change in a test. */
export function loadFixture(name = "example-repo"): Fixture {
  const url = new URL(`../fixtures/github/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as Fixture;
}

export interface FixtureFetch {
  fetchFn: typeof fetch;
  /** Every URL requested, in order. */
  calls: string[];
  /** Requested paths that the fixture does not contain. A test should expect none. */
  unmapped: string[];
}

const PREFIX = "https://api.github.com";

export function fixtureFetch(fixture: Fixture): FixtureFetch {
  const calls: string[] = [];
  const unmapped: string[] = [];

  const fetchFn = (async (input: Parameters<typeof fetch>[0]): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push(url);
    const key = url.startsWith(PREFIX) ? url.slice(PREFIX.length) : url;
    const entry = Object.hasOwn(fixture, key) ? fixture[key] : undefined;
    if (!entry) {
      unmapped.push(key);
      return new Response("fixture missing", { status: 500 });
    }
    if (entry.status === 0) throw new TypeError("fetch failed");
    const body =
      entry.body === undefined ? "" : typeof entry.body === "string" ? entry.body : JSON.stringify(entry.body);
    return new Response(body, { status: entry.status, headers: entry.headers ?? {} });
  }) as typeof fetch;

  return { fetchFn, calls, unmapped };
}
