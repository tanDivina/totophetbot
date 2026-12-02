import type { FieldPath, LoadedSchema } from "../schema/index.js";
import type { Session, Source } from "../session/index.js";

/** Most questions one turn may carry (design section 6). */
export const MAX_QUESTIONS_PER_TURN = 3;

export type QuestionKind = "ask" | "confirm" | "resolve-conflict" | "fix-invalid";

/** What the person is asked to confirm. Only on a question of kind "confirm". */
export interface ProposedValue {
  value: unknown;
  /** Quote and origin, so the person sees where the value came from. */
  source: Source;
  reason: "inferred" | "needs-confirmation";
  assumption?: string;
}

export interface Question {
  path: FieldPath;
  kind: QuestionKind;
  /** `x-interview.question`, resolved with pickText. */
  hint?: string;
  /** `x-interview.examples`, resolved with pickText. */
  examples?: string[];
  /** The field's `x-interview.language` if set, else the session language. */
  language: string;
  /** Kind "confirm" only. */
  proposed?: ProposedValue;
  /** Kind "fix-invalid" only. */
  invalidBy?: "value" | "rule";
}

export type Plan = { step: "ask"; questions: Question[] } | { step: "approval" };

/** Input of `next`. The planner is pure: it reads these and changes nothing. */
export interface PlannerInput {
  session: Session;
  schema: LoadedSchema;
  /** How many questions to return, 1 to 3. Defaults to 3. */
  batchSize?: number;
}
