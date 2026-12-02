import type { FieldPath, LoadedSchema, ValidationIssue } from "../schema/types.js";
import { buildRecord } from "./record.js";
import type { InvalidReason, Session, Step } from "./types.js";

const parentOf = (path: FieldPath): FieldPath => path.slice(0, path.lastIndexOf("/"));

/**
 * Known fields an issue is about: the named field, else the confirmed leaves under it. A path that
 * is no field and has no known field under it (for example an index past the known items) is
 * resolved against its nearest ancestor instead.
 *
 * Only confirmed leaves carry a value a rule can be about. An issue on a container that is absent
 * from the record (a missing required array, or an object whose fields were all skipped) must not
 * flag empty or skipped leaves under it, and it must not climb to the parent either: that would
 * flag every confirmed field of the parent item, which could then never reach approval.
 */
function knownFields(session: Session, path: FieldPath): FieldPath[] {
  const paths = Object.keys(session.fields);
  let current = path;
  while (current !== "") {
    if (Object.hasOwn(session.fields, current)) return [current];
    const under = paths.filter((p) => p.startsWith(`${current}/`));
    if (under.length > 0) return under.filter((p) => session.fields[p]?.status === "confirmed");
    current = parentOf(current);
  }
  return [];
}

/**
 * Fields to ask again for one issue. Skipped fields are never flagged, because skipping is the
 * person's decision (R2.2); an issue that names only skipped fields is ignored. An issue that names
 * no field falls back to the confirmed direct children of the object it sits on.
 *
 * A "required" issue never flags an empty field that is required (`requiredPaths`): that field is
 * simply not asked yet, and `readyForApproval` already holds the session back until it is. Empty
 * fields named by other keywords (dependentRequired, if/then rules) are still flagged, and so are
 * empty "required" targets that are not required themselves (inside an optional object).
 */
function targetsOf(session: Session, issue: ValidationIssue, requiredPaths: ReadonlySet<FieldPath>): FieldPath[] {
  const candidates =
    issue.fields.length > 0
      ? issue.fields.flatMap((f) => knownFields(session, f))
      : Object.keys(session.fields).filter(
          (p) => parentOf(p) === issue.at && session.fields[p]?.status === "confirmed",
        );
  return candidates.filter((p) => {
    const status = session.fields[p]?.status;
    if (status === "skipped") return false;
    if (issue.keyword === "required" && status === "empty" && requiredPaths.has(p)) return false;
    return true;
  });
}

/** Every required field is confirmed or skipped, and nothing is proposed or in conflict. */
function readyForApproval(session: Session, schema: LoadedSchema): boolean {
  for (const state of Object.values(session.fields)) {
    if (state.status === "proposed" || state.status === "conflict") return false;
  }
  for (const info of schema.fields(session)) {
    if (!info.required) continue;
    const status = session.fields[info.path]?.status;
    if (status !== "confirmed" && status !== "skipped") return false;
  }
  return true;
}

/**
 * Assemble the record from confirmed fields and check it against the whole schema (R3.4).
 *
 * 1. Drops every "rule" flag, then flags again from the current result. "value" flags stay.
 * 2. Flags the fields each failing rule names. A rule that names none flags the confirmed
 *    direct children of its object (see `targetsOf`).
 * 3. This is the only transition that sets `step` to "approval": every required field is confirmed or
 *    skipped, nothing is proposed or in conflict, and `invalid` is empty. Called on an approved session
 *    that is still complete, it keeps the approval.
 */
export function checkRecord(session: Session, schema: LoadedSchema): Session {
  const invalid: Record<FieldPath, InvalidReason> = {};
  for (const [path, reason] of Object.entries(session.invalid)) {
    if (reason === "value") invalid[path] = reason;
  }

  const result = schema.validate(buildRecord(session));
  if (!result.ok) {
    const requiredPaths = new Set<FieldPath>(
      schema
        .fields(session)
        .filter((info) => info.required)
        .map((info) => info.path),
    );
    for (const issue of result.issues) {
      for (const path of targetsOf(session, issue, requiredPaths)) {
        if (!Object.hasOwn(invalid, path)) invalid[path] = "rule";
      }
    }
  }

  const complete = Object.keys(invalid).length === 0 && readyForApproval(session, schema);
  const step: Step = complete ? (session.step === "approved" ? "approved" : "approval") : "interviewing";

  const { approval, ...rest } = session;
  return step === "approved" && approval ? { ...rest, invalid, step, approval } : { ...rest, invalid, step };
}
