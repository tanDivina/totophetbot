import { buildSummary, next, type FieldPath, type LoadedSchema, type Session, type Summary } from "@totophetbot/skeleton";
import { frameQuestion, plainQuestion, type FramedQuestion } from "./questions.js";
import { isStringList } from "./guards.js";

// What the web skin shows next. The skeleton planner decides the required questions, up to three
// per turn. The rest of the loop (fields the person reopened, fields the rules checklist needs,
// the other optional details) is the same sequence the skeleton CLI runs, written as a pure
// function so the browser can redraw from a saved session. Nothing here calls a model.

/**
 * Interview bookkeeping that is not part of the session record. It is saved next to the session
 * so a reload resumes at the same question.
 */
export interface Flow {
  /** Optional fields already shown once. */
  optionalAsked: FieldPath[];
  /** Fields the person chose to change. Asked again even when optional. */
  forced: FieldPath[];
}

export const EMPTY_FLOW: Flow = { optionalAsked: [], forced: [] };

/** Optional questions per turn, as in the CLI. */
export const OPTIONAL_BATCH = 3;

const unique = (items: readonly string[]): string[] => [...new Set(items)].sort();

/** Read a saved flow. Anything malformed becomes an empty list, never an error. */
export function normalizeFlow(raw: unknown): Flow {
  const o = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    optionalAsked: isStringList(o["optionalAsked"]) ? unique(o["optionalAsked"]) : [],
    forced: isStringList(o["forced"]) ? unique(o["forced"]) : [],
  };
}

/** The person answered or skipped a turn about these fields: none of them is "pending" any more. */
export function settleAsked(flow: Flow, paths: readonly FieldPath[]): Flow {
  return {
    optionalAsked: unique([...flow.optionalAsked, ...paths]),
    forced: flow.forced.filter((p) => !paths.includes(p)),
  };
}

export function forceField(flow: Flow, path: FieldPath): Flow {
  return { ...flow, forced: unique([...flow.forced, path]) };
}

export type Prompt =
  /** Questions the interview needs answered (planner questions, or fields the person reopened). */
  | { kind: "ask"; questions: FramedQuestion[] }
  /**
   * Optional questions, asked once each. `reason` says why: "checklist" when a rule in the
   * checklist needs the field (R3.4), "details" for the rest.
   */
  | { kind: "optional"; reason: "checklist" | "details"; questions: FramedQuestion[] }
  /** The approval summary, or the approved record. */
  | { kind: "review"; summary: Summary }
  /** The session cannot be summarized. The loop runs `checkRecord` first, so this is a safety net. */
  | { kind: "blocked"; fields: FieldPath[] };

function framePlain(session: Session, schema: LoadedSchema, paths: readonly FieldPath[]): FramedQuestion[] {
  return paths.map((path) => frameQuestion(plainQuestion(session, schema, path), session, schema));
}

/**
 * What to show for a session. Run `checkRecord` on the session first.
 *
 * Order: planner questions (conflicts, proposals to confirm, answers to fix, required fields),
 * then fields the person reopened, then fields an `unknown` checklist item needs
 * (`checklistFields`, from `fieldsToAsk`), then the other optional fields, then the review.
 * An approved session goes straight to the review.
 */
export function resolvePrompt(
  session: Session,
  schema: LoadedSchema,
  flow: Flow,
  checklistFields: readonly FieldPath[] = [],
): Prompt {
  const plan = next({ session, schema });
  if (plan.step === "ask") {
    return { kind: "ask", questions: plan.questions.map((q) => frameQuestion(q, session, schema)) };
  }

  if (session.step !== "approval" && session.step !== "approved") {
    const built = buildSummary(session, schema);
    return { kind: "blocked", fields: built.ok ? [] : built.fields };
  }

  if (session.step === "approval") {
    const isEmpty = (path: FieldPath): boolean => session.fields[path]?.status === "empty";
    const notAsked = (path: FieldPath): boolean => !flow.optionalAsked.includes(path);

    const reopened = flow.forced.filter(isEmpty);
    if (reopened.length > 0) {
      return { kind: "ask", questions: framePlain(session, schema, reopened.slice(0, OPTIONAL_BATCH)) };
    }

    const needed = checklistFields.filter((p) => isEmpty(p) && notAsked(p)).slice(0, OPTIONAL_BATCH);
    if (needed.length > 0) {
      return { kind: "optional", reason: "checklist", questions: framePlain(session, schema, needed) };
    }

    const optional = schema
      .fields(session)
      .filter((f) => !f.required && isEmpty(f.path) && notAsked(f.path))
      .map((f) => f.path)
      .slice(0, OPTIONAL_BATCH);
    if (optional.length > 0) {
      return { kind: "optional", reason: "details", questions: framePlain(session, schema, optional) };
    }
  }

  const built = buildSummary(session, schema);
  return built.ok ? { kind: "review", summary: built.summary } : { kind: "blocked", fields: built.fields };
}
