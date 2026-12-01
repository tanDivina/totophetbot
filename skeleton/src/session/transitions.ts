import { canonicalJson } from "../canonical-json.js";
import type { LoadedSchema } from "../schema/types.js";
import {
  SessionError,
  type FieldPath,
  type FieldState,
  type InvalidReason,
  type Session,
  type Source,
} from "./types.js";

// Every function here returns a new Session and never mutates its input.

export interface CreateSessionOptions {
  language: string;
  documents?: { name: string; text: string }[];
}

export function createSession(schema: LoadedSchema, options: CreateSessionOptions): Session {
  const fields: Record<FieldPath, FieldState> = {};
  for (const info of schema.fields({ arrays: {} })) fields[info.path] = { status: "empty" };
  return {
    version: 1,
    schemaId: schema.id,
    language: options.language,
    fields,
    arrays: {},
    invalid: {},
    documents: (options.documents ?? []).map((d) => ({ name: d.name, text: d.text })),
    turns: [],
    step: "interviewing",
  };
}

// ---------------------------------------------------------------- helpers

function stateOf(session: Session, path: FieldPath): FieldState {
  const state = Object.hasOwn(session.fields, path) ? session.fields[path] : undefined;
  if (!state) throw new SessionError("unknown-field", `unknown field ${path}`, path);
  return state;
}

function notAllowed(path: FieldPath, action: string, status: string): never {
  throw new SessionError("invalid-transition", `cannot ${action} ${path} while it is ${status}`, path);
}

/** Any change moves the session back to interviewing and drops a prior approval (R2.3). */
function changed(
  session: Session,
  changes: Partial<Pick<Session, "fields" | "arrays" | "invalid">>,
): Session {
  const { approval: _approval, ...rest } = session;
  return { ...rest, ...changes, step: "interviewing" };
}

/** Replace one field's state. This also takes the path off the `invalid` list. */
function setField(session: Session, path: FieldPath, state: FieldState): Session {
  const invalid = { ...session.invalid };
  delete invalid[path];
  return changed(session, { fields: { ...session.fields, [path]: state }, invalid });
}

const sameValue = (a: unknown, b: unknown): boolean => canonicalJson(a) === canonicalJson(b);
const copySource = (s: Source): Source => ({ kind: s.kind, turn: s.turn, quote: s.quote });

// ---------------------------------------------------------------- field transitions

/** `empty` or `proposed` to `proposed`. */
export function propose(
  session: Session,
  path: FieldPath,
  value: unknown,
  source: Source,
  reason: "inferred" | "needs-confirmation",
  assumption?: string,
): Session {
  const state = stateOf(session, path);
  if (state.status !== "empty" && state.status !== "proposed") notAllowed(path, "propose", state.status);
  return setField(session, path, {
    status: "proposed",
    value,
    source: copySource(source),
    reason,
    ...(assumption !== undefined ? { assumption } : {}),
  });
}

/** `proposed` to `confirmed`. Only the person's yes reaches this. */
export function confirm(session: Session, path: FieldPath): Session {
  const state = stateOf(session, path);
  if (state.status !== "proposed") return notAllowed(path, "confirm", state.status);
  return setField(session, path, { status: "confirmed", value: state.value, source: state.source });
}

/**
 * Any status except `conflict` to `confirmed`. A different value on an already confirmed field
 * gives `conflict` (R4.3), unless the field is listed in `invalid`: then the person is correcting
 * it and the new value replaces the old one. An equal value leaves the session as it is.
 */
export function answer(session: Session, path: FieldPath, value: unknown, source: Source): Session {
  const state = stateOf(session, path);
  if (state.status === "conflict") return notAllowed(path, "answer", state.status);
  const corrected = Object.hasOwn(session.invalid, path);
  if (state.status === "confirmed" && !corrected) {
    if (sameValue(state.value, value)) return session;
    return setField(session, path, {
      status: "conflict",
      kept: { value: state.value, source: state.source },
      incoming: { value, source: copySource(source) },
    });
  }
  return setField(session, path, { status: "confirmed", value, source: copySource(source) });
}

/** Any status to `skipped` (R2.2). Skipping a skipped field changes nothing. */
export function skip(session: Session, path: FieldPath): Session {
  const state = stateOf(session, path);
  if (state.status === "skipped") return session;
  return setField(session, path, { status: "skipped" });
}

/** `skipped` or `confirmed` to `empty`. */
export function reopen(session: Session, path: FieldPath): Session {
  const state = stateOf(session, path);
  if (state.status !== "skipped" && state.status !== "confirmed") return notAllowed(path, "reopen", state.status);
  return setField(session, path, { status: "empty" });
}

/** The person edits an earlier answer: `confirmed` directly, from any status (R2.3). */
export function change(session: Session, path: FieldPath, value: unknown, source: Source): Session {
  stateOf(session, path);
  return setField(session, path, { status: "confirmed", value, source: copySource(source) });
}

/** `conflict` to `confirmed` with the chosen value. */
export function resolveConflict(session: Session, path: FieldPath, choice: "kept" | "incoming"): Session {
  const state = stateOf(session, path);
  if (state.status !== "conflict") return notAllowed(path, "resolve", state.status);
  const picked = state[choice];
  return setField(session, path, { status: "confirmed", value: picked.value, source: picked.source });
}

/**
 * Mark fields to ask again. Status and value stay as they are, so the question can show the
 * earlier value. Skipped fields are ignored (the person declined them). If a path is already
 * flagged, "value" wins over "rule".
 */
export function flagInvalid(session: Session, paths: readonly FieldPath[], reason: InvalidReason): Session {
  const invalid = { ...session.invalid };
  let touched = false;
  for (const path of paths) {
    const state = stateOf(session, path);
    if (state.status === "skipped") continue;
    const existing = Object.hasOwn(invalid, path) ? invalid[path] : undefined;
    const next: InvalidReason = existing === "value" ? "value" : reason;
    if (existing !== next) {
      invalid[path] = next;
      touched = true;
    }
  }
  return touched ? changed(session, { invalid }) : session;
}

// ---------------------------------------------------------------- arrays of objects

/**
 * Add one item to an array of objects ("yes, there is another tour"). Registers the new
 * item's fields as `empty`. The array's parent item must already exist.
 */
export function addItem(session: Session, schema: LoadedSchema, arrayPath: FieldPath): Session {
  if (!schema.hasField(arrayPath) || !schema.hasField(`${arrayPath}/0`)) {
    throw new SessionError("unknown-array", `${arrayPath} is not an array of objects`, arrayPath);
  }
  const count = Object.hasOwn(session.arrays, arrayPath) ? (session.arrays[arrayPath] ?? 1) : 1;
  const arrays = { ...session.arrays, [arrayPath]: count + 1 };
  const known = schema.fields({ arrays }).map((info) => info.path);
  const prefix = `${arrayPath}/${count}/`;
  if (!known.some((p) => p.startsWith(prefix))) {
    throw new SessionError("unknown-array", `${arrayPath} does not exist yet (its parent item is missing)`, arrayPath);
  }
  const fields = { ...session.fields };
  for (const path of known) if (!Object.hasOwn(fields, path)) fields[path] = { status: "empty" };
  return changed(session, { arrays, fields });
}

// ---------------------------------------------------------------- turns

/** Record which fields the planner asked about. These turns do not change any field. */
export function beginTurn(session: Session, asked: readonly FieldPath[]): Session {
  for (const path of asked) stateOf(session, path);
  return {
    ...session,
    turns: [...session.turns, { index: session.turns.length, asked: [...asked] }],
  };
}

/** Store the person's reply text on the latest turn. */
export function recordReply(session: Session, reply: string): Session {
  const last = session.turns[session.turns.length - 1];
  if (!last) throw new SessionError("invalid-transition", "no turn has begun");
  if (last.reply !== undefined) throw new SessionError("invalid-transition", "the latest turn already has a reply");
  return {
    ...session,
    turns: [...session.turns.slice(0, -1), { index: last.index, asked: [...last.asked], reply }],
  };
}

// ---------------------------------------------------------------- approval

/**
 * Store the approval. Only valid from step `approval`. `at` defaults to the current time;
 * pass it explicitly to keep a caller deterministic.
 */
export function approve(session: Session, hash: string, at: string = new Date().toISOString()): Session {
  if (session.step !== "approval") {
    throw new SessionError("invalid-transition", `cannot approve while the step is ${session.step}`);
  }
  return { ...session, step: "approved", approval: { hash, at } };
}
