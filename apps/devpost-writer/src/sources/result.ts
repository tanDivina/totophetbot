import type { Result, SourceError } from "./types.js";

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function fail<T = never>(error: SourceError): Result<T> {
  return { ok: false, error };
}

/** "2026-12-01T21:05:00.000Z" becomes "2026-12-01 21:05 UTC". */
function readableTime(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

/**
 * One plain sentence or two for the sources screen (R1.4). Never includes repo content.
 * Every message ends by saying the interview carries on without the repo.
 */
export function describeSourceError(error: SourceError): string {
  switch (error.kind) {
    case "bad-url":
      return "That does not look like a GitHub repo link. It should look like https://github.com/owner/repo. We will do the interview without it.";
    case "not-found-or-private":
      return "I could not read that repo. It may be private, or the link may be wrong. We will do the interview without it.";
    case "rate-limited": {
      const when = error.retryAfter ? ` You can try again after ${readableTime(error.retryAfter)}.` : "";
      return `GitHub is asking me to slow down, so I could not read the repo right now.${when} We will do the interview without it.`;
    }
    case "network":
      return "I could not reach GitHub, or it sent something I did not understand. We will do the interview without the repo.";
  }
}
