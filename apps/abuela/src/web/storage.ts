import { SessionError, resume, serialize, type LoadedSchema, type Session } from "@totophetbot/skeleton";
import { EMPTY_FLOW, normalizeFlow, type Flow } from "./flow.js";

// Save and resume of the interview in the browser (R10.6, R10.8). The server never stores
// answers. The session is written with the skeleton's `serialize` and read back with `resume`,
// which checks it against the schema. A session saved under another schema id is discarded.

export const STORAGE_KEY = "totophetbot.abuela.v1";

/** The part of `Storage` this module uses, so tests can pass a plain object. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** A storage that refuses everything. Used when the browser does not give us one (R10.8). */
export const UNAVAILABLE_STORAGE: StorageLike = {
  getItem() {
    throw new Error("storage is not available");
  },
  setItem() {
    throw new Error("storage is not available");
  },
  removeItem() {
    throw new Error("storage is not available");
  },
};

export type LoadResult =
  | { status: "none" }
  | { status: "restored"; session: Session; flow: Flow }
  /** A saved interview was found and removed: it does not fit this schema, or it is damaged. */
  | { status: "discarded"; reason: "schema-mismatch" | "invalid" };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Write the session and the flow. Returns false when the browser refuses (private mode, quota). */
export function saveSession(storage: StorageLike, session: Session, flow: Flow = EMPTY_FLOW): boolean {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, session: serialize(session), flow }));
    return true;
  } catch {
    return false;
  }
}

/** Remove the saved interview. Never throws. */
export function clearSession(storage: StorageLike): void {
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to remove, or storage is blocked. Either way there is nothing left to resume.
  }
}

/**
 * Read the saved interview. Returns "none" when nothing is saved or storage is blocked. A saved
 * session that fails `resume` (another schema id, or damaged) is removed and reported as
 * "discarded", so the next load starts clean.
 */
export function loadSession(storage: StorageLike, schema: LoadedSchema): LoadResult {
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return { status: "none" };
  }
  if (raw === null) return { status: "none" };

  let envelope: unknown;
  try {
    envelope = JSON.parse(raw);
  } catch {
    clearSession(storage);
    return { status: "discarded", reason: "invalid" };
  }
  if (!isRecord(envelope)) {
    clearSession(storage);
    return { status: "discarded", reason: "invalid" };
  }
  const sessionText = envelope["session"];
  if (envelope["version"] !== 1 || typeof sessionText !== "string") {
    clearSession(storage);
    return { status: "discarded", reason: "invalid" };
  }

  try {
    const session = resume(sessionText, schema);
    return { status: "restored", session, flow: normalizeFlow(envelope["flow"]) };
  } catch (error) {
    clearSession(storage);
    const mismatch = error instanceof SessionError && error.code === "schema-mismatch";
    return { status: "discarded", reason: mismatch ? "schema-mismatch" : "invalid" };
  }
}
