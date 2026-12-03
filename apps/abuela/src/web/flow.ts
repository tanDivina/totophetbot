import {
  buildSummary,
  pickText,
  type FieldPath,
  type LoadedSchema,
  type Question,
  type Session,
  type Summary,
} from "@totophetbot/skeleton";
import { frameQuestion, frameTurn, type FramedQuestion } from "./questions.js";

// What the web skin shows next. The skeleton planner decides the required questions. The rest
// of the loop (optional details, "another ingredient?", the reopened fields after a change) is
// the same sequence the skeleton CLI runs, written as a pure function so the browser can redraw
// from a saved session. Nothing here calls a model or reads answer text.

/**
 * Interview bookkeeping that is not part of the session record. It is saved next to the session
 * so a reload resumes at the same question.
 */
export interface Flow {
  /** Optional fields already shown once. */
  optionalAsked: FieldPath[];
  /** "path:count" of arrays where the person said there is no other item. */
  declined: string[];
  /** Fields the person chose to change. Asked again even when optional. */
  forced: FieldPath[];
}

export const EMPTY_FLOW: Flow = { optionalAsked: [], declined: [], forced: [] };

/** Optional questions per turn, as in the CLI. */
export const OPTIONAL_BATCH = 3;

const unique = (items: readonly string[]): string[] => [...new Set(items)].sort();

const isStringList = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

/** Read a saved flow. Anything malformed becomes an empty list, never an error. */
export function normalizeFlow(raw: unknown): Flow {
  const o = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    optionalAsked: isStringList(o["optionalAsked"]) ? unique(o["optionalAsked"]) : [],
    declined: isStringList(o["declined"]) ? unique(o["declined"]) : [],
    forced: isStringList(o["forced"]) ? unique(o["forced"]) : [],
  };
}

/** The person answered or skipped a turn about these fields: none of them is "pending" any more. */
export function settleAsked(flow: Flow, paths: readonly FieldPath[]): Flow {
  return {
    optionalAsked: unique([...flow.optionalAsked, ...paths]),
    declined: flow.declined,
    forced: flow.forced.filter((p) => !paths.includes(p)),
  };
}

export function forceField(flow: Flow, path: FieldPath): Flow {
  return { ...flow, forced: unique([...flow.forced, path]) };
}

export function declineArray(flow: Flow, key: string): Flow {
  return { ...flow, declined: unique([...flow.declined, key]) };
}

/** Key of an array and its current item count, so "no more ingredients" is asked again after one is added. */
export function arrayKey(session: Session, arrayPath: FieldPath): string {
  return `${arrayPath}:${session.arrays[arrayPath] ?? 1}`;
}

export type Prompt =
  /** Questions the interview needs answered (planner questions, or fields the person reopened). */
  | { kind: "ask"; questions: FramedQuestion[] }
  /** Optional details, asked once each. */
  | { kind: "optional"; questions: FramedQuestion[] }
  /** "Is there another item?" for an array of objects. */
  | { kind: "another"; arrayPath: FieldPath; key: string }
  /** The approval summary, or the approved record. */
  | { kind: "review"; summary: Summary }
  /** The session cannot be summarized. The loop runs `checkRecord` first, so this is a safety net. */
  | { kind: "blocked"; fields: FieldPath[] };

const isIndexSegment = (segment: string): boolean => /^(0|[1-9]\d*)$/.test(segment);

/** Paths of arrays of objects, such as "/recipe/ingredients". */
function arrayPaths(session: Session, schema: LoadedSchema): FieldPath[] {
  const found = new Set<FieldPath>();
  for (const info of schema.fields(session)) {
    const segments = info.path.split("/").slice(1);
    segments.forEach((segment, i) => {
      if (isIndexSegment(segment)) found.add(`/${segments.slice(0, i).join("/")}`);
    });
  }
  return [...found].sort();
}

/** A plain question for a field the planner does not ask (an optional or reopened one). */
function plainQuestion(session: Session, schema: LoadedSchema, path: FieldPath): Question {
  const hint = schema.fields(session).find((f) => f.path === path)?.hint ?? {};
  const language = hint.language ?? session.language;
  const question: Question = { path, kind: "ask", language };
  if (hint.question !== undefined) question.hint = pickText(hint.question, language);
  if (hint.examples !== undefined) question.examples = pickText(hint.examples, language);
  return question;
}

function framePlain(session: Session, schema: LoadedSchema, paths: readonly FieldPath[]): FramedQuestion[] {
  return paths.map((path) => {
    const question = plainQuestion(session, schema, path);
    return { path, kind: question.kind, text: frameQuestion(question, session), question };
  });
}

/**
 * What to show for a session. Run `checkRecord` on the session first.
 *
 * Order: planner questions (conflicts, proposals to confirm, answers to fix, required fields),
 * then fields the person reopened, then optional fields, then "another item?", then the review.
 * An approved session goes straight to the review.
 */
export function resolvePrompt(session: Session, schema: LoadedSchema, flow: Flow): Prompt {
  const plan = frameTurn(session, schema);
  if (plan.step === "ask") return { kind: "ask", questions: plan.questions };

  if (session.step !== "approval" && session.step !== "approved") {
    const built = buildSummary(session, schema);
    return { kind: "blocked", fields: built.ok ? [] : built.fields };
  }

  if (session.step === "approval") {
    const reopened = flow.forced.filter((p) => session.fields[p]?.status === "empty");
    if (reopened.length > 0) {
      return { kind: "ask", questions: framePlain(session, schema, reopened.slice(0, OPTIONAL_BATCH)) };
    }

    const optional = schema
      .fields(session)
      .filter((f) => !f.required && session.fields[f.path]?.status === "empty" && !flow.optionalAsked.includes(f.path))
      .map((f) => f.path)
      .slice(0, OPTIONAL_BATCH);
    if (optional.length > 0) return { kind: "optional", questions: framePlain(session, schema, optional) };

    for (const arrayPath of arrayPaths(session, schema)) {
      const key = arrayKey(session, arrayPath);
      if (!flow.declined.includes(key)) return { kind: "another", arrayPath, key };
    }
  }

  const built = buildSummary(session, schema);
  return built.ok ? { kind: "review", summary: built.summary } : { kind: "blocked", fields: built.fields };
}
