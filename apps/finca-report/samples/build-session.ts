/**
 * Builds a session from a sample file (`*.sample.json`) with the skeleton's own transitions.
 * It adds no engine behavior: it only replays what a finished interview would have stored.
 *
 * The result stops at step "approval". The approval hash is computed by the skeleton when a
 * person approves (`approveSession`), so a sample never carries a hand-written hash.
 */
import {
  addItem,
  beginTurn,
  change,
  checkRecord,
  createSession,
  recordReply,
  skip,
  type FieldPath,
  type LoadedSchema,
  type Session,
} from "@totophetbot/skeleton";

/** One answer: the value, the turn whose reply it came from, and the exact words in that reply. */
export interface SampleAnswer {
  value: unknown;
  turn: number;
  quote: string;
}

/** One turn: the fields asked (at most 3) and the reply of the person. */
export interface SampleTurn {
  asked: FieldPath[];
  reply: string;
}

export interface SampleFile {
  /** File base, for example "dia-de-cosecha". */
  name: string;
  /** What the sample shows, in plain English. */
  summary: string;
  /** Session language, "es" or "en". */
  language: string;
  /** The day the interview took place. The report date is never later than this. */
  interviewDate: string;
  /** ISO time stored as the approval time when a test approves the sample. */
  approvedAt: string;
  /** Item count per array of objects, such as `{ "/plots": 2 }`. */
  counts: Record<FieldPath, number>;
  turns: SampleTurn[];
  answers: Record<FieldPath, SampleAnswer>;
  /** Fields the person skipped. */
  skipped: FieldPath[];
}

/** Shorter paths first, so a parent array grows before the arrays inside its items. */
const byDepth = (a: string, b: string): number => a.length - b.length || a.localeCompare(b);

/** Replay a sample into a session at step "approval". Throws when the sample is not complete. */
export function buildSession(sample: SampleFile, schema: LoadedSchema): Session {
  let session = createSession(schema, { language: sample.language });

  for (const path of Object.keys(sample.counts).sort(byDepth)) {
    for (let n = 1; n < (sample.counts[path] ?? 1); n++) session = addItem(session, schema, path);
  }

  for (const turn of sample.turns) {
    session = recordReply(beginTurn(session, turn.asked), turn.reply);
  }

  for (const [path, answer] of Object.entries(sample.answers)) {
    session = change(session, path, answer.value, { kind: "reply", turn: answer.turn, quote: answer.quote });
  }
  for (const path of sample.skipped) session = skip(session, path);

  const checked = checkRecord(session, schema);
  if (checked.step !== "approval") {
    // Names paths only, never values.
    throw new Error(
      `sample ${sample.name} did not reach approval (step ${checked.step}, invalid: ${Object.keys(checked.invalid).join(", ")})`,
    );
  }
  return checked;
}
