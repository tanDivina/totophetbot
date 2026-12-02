import { buildSummary, type FieldPath, type LoadedSchema, type Session, type Summary } from "@totophetbot/skeleton";
import { frameQuestion, frameTurn, localizeQuestion, type FramedQuestion } from "../prompts/index.js";

// What the web skin shows next. The skeleton planner decides the required questions. The rest of
// the loop (the details of each plot, pests, inputs, "another one?", the fields the person
// reopened) is the same sequence the skeleton CLI runs, written as a pure function so the browser
// can redraw from a saved session. Nothing here calls a model or reads answer text.
//
// Order after the required answers: for each plot its notes and harvest, then "another plot?",
// then "another worker?", then pests, then inputs, then the remaining optional fields.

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

/** Key of an array and its current item count, so "another one?" is asked again after one is added. */
export function arrayKey(session: Session, arrayPath: FieldPath): string {
  return `${arrayPath}:${session.arrays[arrayPath] ?? 1}`;
}

/** What an "another one?" question is about. */
export type Topic = "plot" | "harvest" | "worker" | "pest" | "input";

const TOPICS: Record<string, Topic> = {
  "/plots": "plot",
  "/plots/harvest": "harvest",
  "/workers": "worker",
  "/pests": "pest",
  "/inputs": "input",
};

/** "/plots/0/harvest" is the harvest of a plot. Anything that is not an array of the report is undefined. */
export function topicOf(arrayPath: FieldPath): Topic | undefined {
  const bare = arrayPath.replace(/\/\d+(?=\/|$)/g, "");
  return Object.hasOwn(TOPICS, bare) ? TOPICS[bare] : undefined;
}

export type Prompt =
  /** Questions the interview needs answered (planner questions, or fields the person reopened). */
  | { kind: "ask"; questions: FramedQuestion[] }
  /** Optional details, asked once each. `group` is every unasked field of the same item, so one tap can close them all. */
  | { kind: "optional"; questions: FramedQuestion[]; group: FieldPath[] }
  /** "Is there another one?" for an array of objects. */
  | { kind: "another"; arrayPath: FieldPath; key: string; topic: Topic; plotName?: string }
  /** The approval summary, or the approved record. */
  | { kind: "review"; summary: Summary }
  /** The session cannot be summarized. The loop runs `checkRecord` first, so this is a safety net. */
  | { kind: "blocked"; fields: FieldPath[] };

/** "/plots/0/harvest/1/unit" has the parent "/plots/0/harvest/1". */
export const parentOf = (path: FieldPath): FieldPath => path.slice(0, path.lastIndexOf("/"));

/** A confirmed plot name, if there is one. */
function plotNameOf(session: Session, index: number): string | undefined {
  const state = session.fields[`/plots/${index}/name`];
  if (state?.status !== "confirmed" || typeof state.value !== "string") return undefined;
  const name = state.value.replace(/\s+/g, " ").trim();
  return name === "" ? undefined : name;
}

/** Something was confirmed under this prefix, such as "/pests/0/". */
function hasAnswer(session: Session, prefix: string): boolean {
  return Object.entries(session.fields).some(([path, state]) => path.startsWith(prefix) && state.status === "confirmed");
}

/** A plain question for a field the planner does not ask (an optional or reopened one), in the session language. */
function framePlain(session: Session, schema: LoadedSchema, paths: readonly FieldPath[]): FramedQuestion[] {
  return paths.map((path) => {
    const question = localizeQuestion({ path, kind: "ask", language: session.language }, schema, session);
    return { path, kind: question.kind, text: frameQuestion(question, session), question };
  });
}

/** The next optional group, "another one?" question or reopened field, or undefined when none is left. */
function nextDetail(session: Session, schema: LoadedSchema, flow: Flow): Prompt | undefined {
  const reopened = flow.forced.filter((p) => session.fields[p]?.status === "empty");
  if (reopened.length > 0) {
    return { kind: "ask", questions: framePlain(session, schema, reopened.slice(0, OPTIONAL_BATCH)) };
  }

  const infos = schema.fields(session);

  /** Optional fields still empty and not shown yet, whose path passes `match`. */
  const waiting = (match: (path: FieldPath) => boolean): FieldPath[] =>
    infos
      .filter(
        (f) =>
          !f.required &&
          session.fields[f.path]?.status === "empty" &&
          !flow.optionalAsked.includes(f.path) &&
          match(f.path),
      )
      .map((f) => f.path);

  /** One item's optional fields, at most one batch at a time. */
  const groupPrompt = (match: (path: FieldPath) => boolean): Prompt | undefined => {
    const paths = waiting(match);
    const first = paths[0];
    if (first === undefined) return undefined;
    const group = paths.filter((p) => parentOf(p) === parentOf(first));
    return { kind: "optional", group, questions: framePlain(session, schema, group.slice(0, OPTIONAL_BATCH)) };
  };

  const itemGroup = (parent: FieldPath): Prompt | undefined => groupPrompt((p) => parentOf(p) === parent);

  /** "Another one?" for an array. With `needsAnswer`, only when the last item holds an answer. */
  const another = (arrayPath: FieldPath, needsAnswer: boolean): Prompt | undefined => {
    const topic = topicOf(arrayPath);
    if (topic === undefined) return undefined;
    const key = arrayKey(session, arrayPath);
    if (flow.declined.includes(key)) return undefined;
    const count = session.arrays[arrayPath] ?? 1;
    if (needsAnswer && !hasAnswer(session, `${arrayPath}/${count - 1}/`)) return undefined;
    const harvestOf = /^\/plots\/(\d+)\/harvest$/.exec(arrayPath);
    const plotName = harvestOf?.[1] === undefined ? undefined : plotNameOf(session, Number(harvestOf[1]));
    return plotName === undefined
      ? { kind: "another", arrayPath, key, topic }
      : { kind: "another", arrayPath, key, topic, plotName };
  };

  // Each plot: its notes, then each harvest, then "another harvest here?".
  const plotCount = session.arrays["/plots"] ?? 1;
  for (let i = 0; i < plotCount; i++) {
    const plot = `/plots/${i}`;
    const own = itemGroup(plot);
    if (own) return own;
    const harvest = `${plot}/harvest`;
    const harvestCount = session.arrays[harvest] ?? 1;
    for (let h = 0; h < harvestCount; h++) {
      const item = itemGroup(`${harvest}/${h}`);
      if (item) return item;
    }
    const moreHarvest = another(harvest, true);
    if (moreHarvest) return moreHarvest;
  }
  const morePlots = another("/plots", false);
  if (morePlots) return morePlots;

  const moreWorkers = another("/workers", false);
  if (moreWorkers) return moreWorkers;

  for (const array of ["/pests", "/inputs"]) {
    const count = session.arrays[array] ?? 1;
    for (let n = 0; n < count; n++) {
      const item = itemGroup(`${array}/${n}`);
      if (item) return item;
    }
    const more = another(array, true);
    if (more) return more;
  }

  // What is left: the weather notes, the problems and the next actions.
  return groupPrompt(() => true);
}

/**
 * What to show for a session. Run `checkRecord` on the session first.
 *
 * Order: planner questions (conflicts, proposals to confirm, answers to fix, required fields),
 * then fields the person reopened, then optional details and "another one?" (see `nextDetail`),
 * then the review. An approved session goes straight to the review.
 */
export function resolvePrompt(session: Session, schema: LoadedSchema, flow: Flow): Prompt {
  const plan = frameTurn(session, schema);
  if (plan.step === "ask") return { kind: "ask", questions: plan.questions };

  if (session.step !== "approval" && session.step !== "approved") {
    const built = buildSummary(session, schema);
    return { kind: "blocked", fields: built.ok ? [] : built.fields };
  }

  if (session.step === "approval") {
    const detail = nextDetail(session, schema, flow);
    if (detail) return detail;
  }

  const built = buildSummary(session, schema);
  return built.ok ? { kind: "review", summary: built.summary } : { kind: "blocked", fields: built.fields };
}
