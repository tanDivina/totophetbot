import { SessionError, resume, serialize, type LoadedSchema, type Session } from "@totophetbot/skeleton";
import { normalizeFlow, type Flow } from "./flow.js";
import { isRecord } from "./guards.js";
import { schemaForRepo } from "./schema.js";
import { normalizeDraft, normalizeSources, type DraftState, type SourcesState } from "./sources.js";

// Save and resume of the interview in the browser (R6.3). The server never stores answers.
// Everything is one key: the session (written with the skeleton's `serialize`), the interview
// bookkeeping, what the sources screen read, and the story draft. The session is read back with
// `resume`, which checks it against the schema. A session saved under another schema id is
// discarded, and so is anything that is damaged.

export const STORAGE_KEY = "totophetbot.devpost-writer.v1";

/** The part of `Storage` this module uses, so tests can pass a plain object. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SavedState {
  session: Session;
  flow: Flow;
  sources: SourcesState;
  draft: DraftState | null;
}

export type LoadResult =
  | { status: "none" }
  | { status: "restored"; saved: SavedState; schema: LoadedSchema }
  /** A saved interview was found and removed: it does not fit this schema, or it is damaged. */
  | { status: "discarded"; reason: "schema-mismatch" | "invalid" };

/** Write the saved state. Returns false when the browser refuses (private mode, quota). */
export function saveState(storage: StorageLike, state: SavedState): boolean {
  try {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        session: serialize(state.session),
        flow: state.flow,
        sources: state.sources,
        draft: state.draft,
      }),
    );
    return true;
  } catch {
    return false;
  }
}

/** Remove the saved interview. Never throws. */
export function clearState(storage: StorageLike): void {
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to remove, or storage is blocked. Either way there is nothing left to resume.
  }
}

/**
 * Read the saved state. Returns "none" when nothing is saved or storage is blocked. A saved
 * session that fails `resume` (another schema id, or damaged) is removed and reported as
 * "discarded", so the next load starts clean. `schemaFor` gives the schema for the repo the
 * sources were read from; by default it is the app's own `schemaForRepo`.
 */
export function loadState(
  storage: StorageLike,
  schemaFor: (repoUrl: string | undefined) => LoadedSchema = schemaForRepo,
): LoadResult {
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return { status: "none" };
  }
  if (raw === null) return { status: "none" };

  const discard = (reason: "schema-mismatch" | "invalid"): LoadResult => {
    clearState(storage);
    return { status: "discarded", reason };
  };

  let envelope: unknown;
  try {
    envelope = JSON.parse(raw);
  } catch {
    return discard("invalid");
  }
  if (!isRecord(envelope)) return discard("invalid");
  const sessionText = envelope["session"];
  if (envelope["version"] !== 1 || typeof sessionText !== "string") return discard("invalid");

  const sources = normalizeSources(envelope["sources"]);
  const schema = schemaFor(sources.facts?.ref.url);
  try {
    const session = resume(sessionText, schema);
    return {
      status: "restored",
      saved: { session, flow: normalizeFlow(envelope["flow"]), sources, draft: normalizeDraft(envelope["draft"]) },
      schema,
    };
  } catch (error) {
    return discard(error instanceof SessionError && error.code === "schema-mismatch" ? "schema-mismatch" : "invalid");
  }
}
