import { pickText, type FieldInfo, type FieldPath } from "../schema/index.js";
import { MAX_QUESTIONS_PER_TURN, type Plan, type PlannerInput, type Question } from "./types.js";

function clampBatch(size: number | undefined): number {
  if (size === undefined || !Number.isFinite(size)) return MAX_QUESTIONS_PER_TURN;
  return Math.min(MAX_QUESTIONS_PER_TURN, Math.max(1, Math.floor(size)));
}

/**
 * Pick the next questions (design section 6). Pure: reads the input, changes nothing.
 * Candidate groups, in order: conflict, proposed, invalid, required empty.
 * Skipped fields are never asked. With no candidate left the plan is "approval".
 */
export function next(input: PlannerInput): Plan {
  const { session, schema } = input;
  const limit = clampBatch(input.batchSize);

  const infos = schema.fields(session);
  const rank = new Map<FieldPath, number>();
  const info = new Map<FieldPath, FieldInfo>();
  infos.forEach((f, i) => {
    rank.set(f.path, i);
    info.set(f.path, f);
  });
  const byAskOrder = (a: FieldPath, b: FieldPath): number =>
    (rank.get(a) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b) ?? Number.MAX_SAFE_INTEGER) || (a < b ? -1 : a > b ? 1 : 0);

  const paths = Object.keys(session.fields).sort(byAskOrder);
  const seen = new Set<FieldPath>();
  const questions: Question[] = [];

  const make = (path: FieldPath, kind: Question["kind"]): Question => {
    const hint = info.get(path)?.hint ?? {};
    const language = hint.language ?? session.language;
    const q: Question = { path, kind, language };
    if (hint.question !== undefined) q.hint = pickText(hint.question, language);
    if (hint.examples !== undefined) q.examples = pickText(hint.examples, language);
    return q;
  };

  const add = (path: FieldPath, kind: Question["kind"], extra?: Partial<Question>): void => {
    if (questions.length >= limit || seen.has(path)) return;
    seen.add(path);
    questions.push({ ...make(path, kind), ...extra });
  };

  for (const path of paths) {
    if (session.fields[path]?.status === "conflict") add(path, "resolve-conflict");
  }
  for (const path of paths) {
    const state = session.fields[path];
    if (state?.status !== "proposed") continue;
    const proposed: NonNullable<Question["proposed"]> = {
      value: state.value,
      source: state.source,
      reason: state.reason,
    };
    if (state.assumption !== undefined) proposed.assumption = state.assumption;
    add(path, "confirm", { proposed });
  }
  for (const path of Object.keys(session.invalid).sort(byAskOrder)) {
    const by = session.invalid[path];
    const status = session.fields[path]?.status;
    if (by === undefined || status === "skipped") continue;
    add(path, "fix-invalid", { invalidBy: by });
  }
  for (const f of infos) {
    if (f.required && session.fields[f.path]?.status === "empty") add(f.path, "ask");
  }

  return questions.length === 0 ? { step: "approval" } : { step: "ask", questions };
}
