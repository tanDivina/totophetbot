import { canonicalJson } from "../canonical-json.js";
import type { LoadedSchema } from "../schema/types.js";
import {
  SessionError,
  type FieldPath,
  type FieldState,
  type InvalidReason,
  type Session,
  type Source,
  type Step,
  type Turn,
} from "./types.js";

/** JSON with keys in a stable order, so equal sessions give equal text. */
export function serialize(session: Session): string {
  return canonicalJson(session);
}

type Json = Record<string, unknown>;

const isRecord = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const fail = (message: string): never => {
  throw new SessionError("invalid-session", message);
};
const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;

function parseSource(v: unknown, where: string): Source {
  if (!isRecord(v)) return fail(`${where}: the source is missing`);
  const { kind, turn, quote } = v;
  if ((kind !== "reply" && kind !== "document") || !isCount(turn) || typeof quote !== "string") {
    return fail(`${where}: the source is malformed`);
  }
  return { kind, turn, quote };
}

function parseField(v: unknown, path: FieldPath): FieldState {
  if (!isRecord(v)) return fail(`${path}: the field state is malformed`);
  switch (v["status"]) {
    case "empty":
      return { status: "empty" };
    case "skipped":
      return { status: "skipped" };
    case "confirmed":
      if (!Object.hasOwn(v, "value")) return fail(`${path}: a confirmed field needs a value`);
      return { status: "confirmed", value: v["value"], source: parseSource(v["source"], path) };
    case "proposed": {
      if (!Object.hasOwn(v, "value")) return fail(`${path}: a proposed field needs a value`);
      const reason = v["reason"];
      if (reason !== "inferred" && reason !== "needs-confirmation") return fail(`${path}: unknown proposal reason`);
      const assumption = v["assumption"];
      if (assumption !== undefined && typeof assumption !== "string") return fail(`${path}: malformed assumption`);
      return {
        status: "proposed",
        value: v["value"],
        source: parseSource(v["source"], path),
        reason,
        ...(assumption !== undefined ? { assumption } : {}),
      };
    }
    case "conflict": {
      const side = (name: "kept" | "incoming") => {
        const part = v[name];
        if (!isRecord(part) || !Object.hasOwn(part, "value")) return fail(`${path}: malformed conflict`);
        return { value: part["value"], source: parseSource(part["source"], path) };
      };
      return { status: "conflict", kept: side("kept"), incoming: side("incoming") };
    }
    default:
      return fail(`${path}: unknown field status`);
  }
}

/**
 * Parse a serialized session and check it against the schema: version, schema id, every path,
 * and the invariants the transitions keep. `resume(serialize(s))` equals `s` (R2.4).
 * Messages name paths, never values.
 */
export function resume(json: string, schema: LoadedSchema): Session {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return fail("the session is not valid JSON");
  }
  if (!isRecord(raw)) return fail("the session must be a JSON object");
  if (raw["version"] !== 1) return fail("unsupported session version");
  if (raw["schemaId"] !== schema.id) {
    throw new SessionError("schema-mismatch", "the session was saved with a different schema");
  }
  const language = raw["language"];
  if (typeof language !== "string" || language === "") return fail("the language is missing");

  // arrays
  if (!isRecord(raw["arrays"])) return fail("arrays is malformed");
  const arrays: Record<FieldPath, number> = {};
  for (const [path, count] of Object.entries(raw["arrays"])) {
    if (!isCount(count) || count < 1) return fail(`${path}: the item count must be a positive integer`);
    if (!schema.hasField(path) || !schema.hasField(`${path}/0`)) return fail(`${path}: not an array of objects in the schema`);
    arrays[path] = count;
  }

  // fields: exactly the paths the schema lists for these array counts
  if (!isRecord(raw["fields"])) return fail("fields is malformed");
  const fields: Record<FieldPath, FieldState> = {};
  for (const [path, state] of Object.entries(raw["fields"])) {
    if (!schema.hasField(path)) return fail(`${path}: not a field of the schema`);
    fields[path] = parseField(state, path);
  }
  const expected = schema.fields({ arrays }).map((info) => info.path);
  for (const path of expected) if (!Object.hasOwn(fields, path)) return fail(`${path}: the field is missing`);
  if (Object.keys(fields).length !== expected.length) return fail("the session has fields the schema does not list");

  // invalid
  if (!isRecord(raw["invalid"])) return fail("invalid is malformed");
  const invalid: Record<FieldPath, InvalidReason> = {};
  for (const [path, reason] of Object.entries(raw["invalid"])) {
    if (reason !== "value" && reason !== "rule") return fail(`${path}: unknown invalid reason`);
    const state = fields[path];
    if (!state || state.status === "skipped") return fail(`${path}: cannot be flagged invalid`);
    invalid[path] = reason;
  }

  // documents
  if (!Array.isArray(raw["documents"])) return fail("documents is malformed");
  const documents = raw["documents"].map((d: unknown, i) => {
    if (!isRecord(d) || typeof d["name"] !== "string" || typeof d["text"] !== "string") {
      return fail(`documents/${i} is malformed`);
    }
    return { name: d["name"], text: d["text"] };
  });

  // turns
  if (!Array.isArray(raw["turns"])) return fail("turns is malformed");
  const turns = raw["turns"].map((t: unknown, i): Turn => {
    if (!isRecord(t) || t["index"] !== i || !Array.isArray(t["asked"])) return fail(`turns/${i} is malformed`);
    const asked = t["asked"].map((p: unknown) => {
      if (typeof p !== "string" || !Object.hasOwn(fields, p)) return fail(`turns/${i} names an unknown field`);
      return p;
    });
    const reply = t["reply"];
    if (reply !== undefined && typeof reply !== "string") return fail(`turns/${i} has a malformed reply`);
    return { index: i, asked, ...(reply !== undefined ? { reply } : {}) };
  });

  // step and approval
  const step = raw["step"];
  if (step !== "interviewing" && step !== "approval" && step !== "approved") return fail("unknown step");
  const rawApproval = raw["approval"];
  const session: Session = {
    version: 1,
    schemaId: schema.id,
    language,
    fields,
    arrays,
    invalid,
    documents,
    turns,
    step: step as Step,
  };
  if (step === "approved") {
    if (!isRecord(rawApproval) || typeof rawApproval["hash"] !== "string" || typeof rawApproval["at"] !== "string") {
      return fail("an approved session needs an approval");
    }
    session.approval = { hash: rawApproval["hash"], at: rawApproval["at"] };
  } else if (rawApproval !== undefined) {
    return fail("only an approved session can carry an approval");
  }
  return session;
}
