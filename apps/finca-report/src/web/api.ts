import { HTTP_STATUS, type TurnErrorCode, type TurnResponse } from "./turn.js";

// Client side of POST /api/turn. The fetch function is passed in, so tests need no network.

export const TURN_ENDPOINT = "/api/turn";

export type ApiErrorCode = TurnErrorCode | "network";

export type PostTurnResult = { ok: true; response: TurnResponse } | { ok: false; code: ApiErrorCode };

/** The slice of `fetch` this module uses. */
export type FetchLike = (
  input: string,
  init: { method: "POST"; headers: Record<string, string>; body: string },
) => Promise<{ json(): Promise<unknown> }>;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const isErrorCode = (v: unknown): v is TurnErrorCode => typeof v === "string" && Object.hasOwn(HTTP_STATUS, v);

/** Read the route's JSON. Anything that is not the documented success or error shape is "internal". */
export function readTurnResult(json: unknown): PostTurnResult {
  if (!isRecord(json)) return { ok: false, code: "internal" };

  const session = json["session"];
  if (typeof session === "string") {
    return {
      ok: true,
      response: { session, couldNotRead: json["couldNotRead"] === true, understood: json["understood"] === true },
    };
  }

  const error = json["error"];
  if (isRecord(error)) {
    const code = error["code"];
    if (isErrorCode(code)) return { ok: false, code };
  }
  return { ok: false, code: "internal" };
}

/** What the page sends for one reply. `today` is the device date, for "hoy" and "ayer". */
export interface TurnRequest {
  session: string;
  reply: string;
  today?: string;
}

/** Send a reply. A network failure and an unreadable response both come back as an error code. */
export async function postTurn(fetchFn: FetchLike, body: TurnRequest): Promise<PostTurnResult> {
  let json: unknown;
  try {
    const response = await fetchFn(TURN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    json = await response.json();
  } catch (error) {
    // A fetch failure is a network error. A body that is not JSON is a server fault.
    return { ok: false, code: error instanceof SyntaxError ? "internal" : "network" };
  }
  return readTurnResult(json);
}
