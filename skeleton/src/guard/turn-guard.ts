/**
 * A turn guard for server routes. Pure and dependency-free: it reads no environment on its own,
 * keeps its counters in memory, and takes the clock as a parameter so tests need no timers.
 *
 * Two limits:
 * - `maxTurnsPerSession`: a session may hold at most this many turns. The caller counts the turns
 *   from the session it was sent.
 * - a fixed-window rate limit per client key (the route uses the client IP): at most
 *   `ratePerMinute` requests in each window of one minute.
 *
 * Memory is per server instance. On serverless hosting each instance has its own counters, so the
 * rate limit is a brake on abuse and not an exact quota.
 */

export const DEFAULT_MAX_TURNS = 40;
export const DEFAULT_RATE_LIMIT_PER_MINUTE = 20;
export const RATE_WINDOW_MS = 60_000;
/** Upper bound on tracked client keys, so a flood of made-up keys cannot grow memory without limit. */
const MAX_TRACKED_KEYS = 10_000;

export type GuardEnv = Readonly<Record<string, string | undefined>>;

export interface TurnGuardOptions {
  /** Default 40. */
  maxTurnsPerSession?: number;
  /** Default 20. */
  ratePerMinute?: number;
  /** Milliseconds, like `Date.now`. Default `Date.now`. */
  now?: () => number;
}

export type GuardDecision =
  | { ok: true }
  | { ok: false; reason: "rate-limited"; retryAfterSeconds: number }
  | { ok: false; reason: "too-many-turns"; maxTurns: number };

export interface TurnGuard {
  readonly maxTurnsPerSession: number;
  readonly ratePerMinute: number;
  /** Count one request from `clientKey` and say whether it is within the rate limit. */
  checkRate(clientKey: string): GuardDecision;
  /** Say whether a session that holds `turnsInSession` turns is within the turn limit. */
  checkTurns(turnsInSession: number): GuardDecision;
}

/** A positive whole number from text, or `fallback` when the text is missing or not one. */
function positiveInt(text: string | undefined, fallback: number): number {
  if (text === undefined || !/^\s*\d+\s*$/.test(text)) return fallback;
  const n = Number.parseInt(text, 10);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

/** Read `MAX_TURNS` and `RATE_LIMIT_PER_MINUTE`. A missing or invalid value falls back to the default. */
export function turnGuardOptionsFromEnv(env: GuardEnv): TurnGuardOptions {
  return {
    maxTurnsPerSession: positiveInt(env["MAX_TURNS"], DEFAULT_MAX_TURNS),
    ratePerMinute: positiveInt(env["RATE_LIMIT_PER_MINUTE"], DEFAULT_RATE_LIMIT_PER_MINUTE),
  };
}

interface Bucket {
  startedAt: number;
  count: number;
}

const positiveNumber = (n: number | undefined, fallback: number): number =>
  n !== undefined && Number.isSafeInteger(n) && n > 0 ? n : fallback;

export function createTurnGuard(options: TurnGuardOptions = {}): TurnGuard {
  const maxTurnsPerSession = positiveNumber(options.maxTurnsPerSession, DEFAULT_MAX_TURNS);
  const ratePerMinute = positiveNumber(options.ratePerMinute, DEFAULT_RATE_LIMIT_PER_MINUTE);
  const now = options.now ?? Date.now;
  const windows = new Map<string, Bucket>();

  function makeRoom(at: number): void {
    if (windows.size < MAX_TRACKED_KEYS) return;
    for (const [key, w] of windows) {
      if (at - w.startedAt >= RATE_WINDOW_MS) windows.delete(key);
    }
    // Still full: every key is live. Drop the oldest ones, which a Map keeps first.
    for (const key of windows.keys()) {
      if (windows.size < MAX_TRACKED_KEYS) break;
      windows.delete(key);
    }
  }

  return {
    maxTurnsPerSession,
    ratePerMinute,

    checkRate(clientKey) {
      const at = now();
      const current = windows.get(clientKey);
      if (current === undefined || at - current.startedAt >= RATE_WINDOW_MS || at < current.startedAt) {
        if (current === undefined) makeRoom(at);
        windows.set(clientKey, { startedAt: at, count: 1 });
        return { ok: true };
      }
      if (current.count >= ratePerMinute) {
        const retryAfterSeconds = Math.max(1, Math.ceil((current.startedAt + RATE_WINDOW_MS - at) / 1000));
        return { ok: false, reason: "rate-limited", retryAfterSeconds };
      }
      current.count += 1;
      return { ok: true };
    },

    checkTurns(turnsInSession) {
      return turnsInSession > maxTurnsPerSession
        ? { ok: false, reason: "too-many-turns", maxTurns: maxTurnsPerSession }
        : { ok: true };
    },
  };
}
