import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_MAX_TURNS,
  DEFAULT_RATE_LIMIT_PER_MINUTE,
  RATE_WINDOW_MS,
  createTurnGuard,
  turnGuardOptionsFromEnv,
} from "../src/guard/index.js";

/** A clock the test moves by hand. */
function fakeClock(start = 1_000_000) {
  let t = start;
  return {
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
    set: (ms: number) => {
      t = ms;
    },
  };
}

describe("turnGuardOptionsFromEnv", () => {
  it("defaults to 40 turns and 20 requests per minute", () => {
    expect(DEFAULT_MAX_TURNS).toBe(40);
    expect(DEFAULT_RATE_LIMIT_PER_MINUTE).toBe(20);
    expect(turnGuardOptionsFromEnv({})).toEqual({ maxTurnsPerSession: 40, ratePerMinute: 20 });
  });

  it("reads MAX_TURNS and RATE_LIMIT_PER_MINUTE", () => {
    expect(turnGuardOptionsFromEnv({ MAX_TURNS: "12", RATE_LIMIT_PER_MINUTE: " 5 " })).toEqual({
      maxTurnsPerSession: 12,
      ratePerMinute: 5,
    });
  });

  it.each(["0", "-3", "abc", "2.5", "", "1e3", "99999999999999999999"])("falls back to the defaults for %j", (bad) => {
    expect(turnGuardOptionsFromEnv({ MAX_TURNS: bad, RATE_LIMIT_PER_MINUTE: bad })).toEqual({
      maxTurnsPerSession: 40,
      ratePerMinute: 20,
    });
  });

  it("feeds createTurnGuard", () => {
    const guard = createTurnGuard(turnGuardOptionsFromEnv({ MAX_TURNS: "7", RATE_LIMIT_PER_MINUTE: "3" }));
    expect(guard.maxTurnsPerSession).toBe(7);
    expect(guard.ratePerMinute).toBe(3);
  });
});

describe("checkTurns", () => {
  it("allows a session up to the limit and refuses one past it", () => {
    const guard = createTurnGuard({ maxTurnsPerSession: 3 });
    for (const n of [0, 1, 2, 3]) expect(guard.checkTurns(n)).toEqual({ ok: true });
    expect(guard.checkTurns(4)).toEqual({ ok: false, reason: "too-many-turns", maxTurns: 3 });
    expect(guard.checkTurns(500)).toEqual({ ok: false, reason: "too-many-turns", maxTurns: 3 });
  });

  it("uses 40 by default", () => {
    const guard = createTurnGuard();
    expect(guard.checkTurns(40).ok).toBe(true);
    expect(guard.checkTurns(41).ok).toBe(false);
  });

  it("ignores an invalid limit and uses the default", () => {
    expect(createTurnGuard({ maxTurnsPerSession: 0 }).maxTurnsPerSession).toBe(40);
    expect(createTurnGuard({ maxTurnsPerSession: Number.NaN }).maxTurnsPerSession).toBe(40);
    expect(createTurnGuard({ ratePerMinute: -1 }).ratePerMinute).toBe(20);
  });
});

describe("checkRate with a fake clock", () => {
  it("allows the limit within a window, then refuses with the seconds left", () => {
    const clock = fakeClock();
    const guard = createTurnGuard({ ratePerMinute: 3, now: clock.now });

    expect(guard.checkRate("1.2.3.4")).toEqual({ ok: true });
    clock.advance(1_000);
    expect(guard.checkRate("1.2.3.4")).toEqual({ ok: true });
    clock.advance(9_000);
    expect(guard.checkRate("1.2.3.4")).toEqual({ ok: true });

    // 10 s into a 60 s window that began at the first request.
    expect(guard.checkRate("1.2.3.4")).toEqual({ ok: false, reason: "rate-limited", retryAfterSeconds: 50 });
  });

  it("opens a new window once the old one has run for a full minute", () => {
    const clock = fakeClock();
    const guard = createTurnGuard({ ratePerMinute: 2, now: clock.now });
    guard.checkRate("a");
    guard.checkRate("a");
    clock.advance(RATE_WINDOW_MS - 1);
    expect(guard.checkRate("a").ok).toBe(false);
    clock.advance(1);
    expect(guard.checkRate("a")).toEqual({ ok: true });
    expect(guard.checkRate("a")).toEqual({ ok: true });
    expect(guard.checkRate("a").ok).toBe(false);
  });

  it("is a fixed window, not a sliding one", () => {
    const clock = fakeClock();
    const guard = createTurnGuard({ ratePerMinute: 2, now: clock.now });
    expect(guard.checkRate("a").ok).toBe(true); // window starts
    clock.advance(59_000);
    expect(guard.checkRate("a").ok).toBe(true);
    clock.advance(1_000); // exactly one minute after the first request
    expect(guard.checkRate("a").ok).toBe(true); // a fresh window, so two more fit
    expect(guard.checkRate("a").ok).toBe(true);
    expect(guard.checkRate("a").ok).toBe(false);
  });

  it("keeps a separate count for each client", () => {
    const clock = fakeClock();
    const guard = createTurnGuard({ ratePerMinute: 1, now: clock.now });
    expect(guard.checkRate("a").ok).toBe(true);
    expect(guard.checkRate("a").ok).toBe(false);
    expect(guard.checkRate("b").ok).toBe(true);
    expect(guard.checkRate("b").ok).toBe(false);
  });

  it("reports at least one second to wait", () => {
    const clock = fakeClock();
    const guard = createTurnGuard({ ratePerMinute: 1, now: clock.now });
    guard.checkRate("a");
    clock.advance(RATE_WINDOW_MS - 1);
    expect(guard.checkRate("a")).toEqual({ ok: false, reason: "rate-limited", retryAfterSeconds: 1 });
  });

  it("starts a new window when the clock moves backwards", () => {
    const clock = fakeClock(5_000_000);
    const guard = createTurnGuard({ ratePerMinute: 1, now: clock.now });
    expect(guard.checkRate("a").ok).toBe(true);
    clock.set(1_000);
    expect(guard.checkRate("a").ok).toBe(true);
  });

  it("uses 20 per minute by default", () => {
    const clock = fakeClock();
    const guard = createTurnGuard({ now: clock.now });
    for (let i = 0; i < 20; i += 1) expect(guard.checkRate("a").ok).toBe(true);
    expect(guard.checkRate("a").ok).toBe(false);
  });

  it("stays usable when more clients than it tracks arrive in one window", () => {
    const clock = fakeClock();
    const guard = createTurnGuard({ ratePerMinute: 1, now: clock.now });
    for (let i = 0; i < 10_050; i += 1) expect(guard.checkRate(`client-${i}`).ok).toBe(true);
    expect(guard.checkRate("client-10049").ok).toBe(false);
    expect(guard.checkRate("brand-new").ok).toBe(true);
  });

  it("allows exactly min(requests, limit) at one instant, for any limit", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 60 }), fc.integer({ min: 0, max: 200 }), (limit, requests) => {
        const clock = fakeClock();
        const guard = createTurnGuard({ ratePerMinute: limit, now: clock.now });
        let allowed = 0;
        for (let i = 0; i < requests; i += 1) if (guard.checkRate("ip").ok) allowed += 1;
        return allowed === Math.min(requests, limit);
      }),
    );
  });
});
