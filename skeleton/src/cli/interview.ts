/**
 * The interview loop of design section 1, as one function that any terminal (or test) can drive:
 *
 *   checkRecord -> planner.next -> show questions -> read reply -> extract.run -> ... ->
 *   summary -> approve -> export JSON and Markdown
 *
 * All input and output goes through `InterviewIO`, so the loop never touches stdin or the
 * network by itself. The model only proposes values (through `extract`); code decides what is
 * stored. Conflicts, skips, "another item?" and approval are answered by the person and applied
 * by code, never by the model. Nothing here logs answer text.
 */

import { extract } from "../extract/index.js";
import { toJson, toMarkdown } from "../export/index.js";
import { next, type Question } from "../planner/index.js";
import type { ModelProvider } from "../providers/index.js";
import { pickText, type FieldInfo, type FieldPath, type LoadedSchema } from "../schema/index.js";
import { isNode, unescapeSegment } from "../schema/tree.js";
import {
  addItem,
  beginTurn,
  checkRecord,
  createSession,
  recordReply,
  reopen,
  resolveConflict,
  skip,
  type Session,
} from "../session/index.js";
import { approveSession, buildSummary, type SummaryRow } from "../summary/index.js";
import { messagesFor } from "./messages.js";

export interface InterviewIO {
  /** Show the prompt, then resolve with the next line the person types. `null` means the input ended. */
  read(prompt: string): Promise<string | null>;
  /** Print one block of text followed by a newline. */
  write(text: string): void;
}

export interface RunInterviewOptions {
  schema: LoadedSchema;
  provider: ModelProvider;
  /** Session language, BCP 47. */
  language: string;
  io: InterviewIO;
  /** Store one export file and resolve with the location to show the person. */
  saveFile(fileName: string, content: string): Promise<string>;
  /** Start of the export file names. Default "interview". */
  baseName?: string;
  /** Sources the app supplies, such as a README. */
  documents?: { name: string; text: string }[];
  /** Clock for the approval time and the file names. Default: the system clock. */
  now?: () => string;
}

export type InterviewResult =
  | { status: "exported"; files: string[]; session: Session }
  | { status: "aborted"; reason: "input-ended" | "quit"; session: Session };

/** Thrown inside the loop when the input ends or the person types /quit. */
class Stop extends Error {
  readonly reason: "input-ended" | "quit";
  constructor(reason: "input-ended" | "quit") {
    super(reason);
    this.name = "Stop";
    this.reason = reason;
  }
}

const QUESTIONS_PER_OPTIONAL_TURN = 3;
const isIndexSegment = (segment: string): boolean => /^(0|[1-9]\d*)$/.test(segment);

/** A value as the person would read it. */
export function displayValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.every((v) => typeof v === "string" || typeof v === "number")) {
    return value.join(", ");
  }
  if (typeof value === "object" && value !== null) return JSON.stringify(value);
  return String(value);
}

type Command = { name: "skip"; numbers: number[] } | { name: "done" };

function parseCommand(reply: string): Command | undefined {
  const skipMatch = /^\/skip(?:\s+([\d\s,]+))?$/i.exec(reply);
  if (skipMatch) {
    const numbers = (skipMatch[1] ?? "").split(/[\s,]+/).filter((t) => t !== "").map(Number);
    return { name: "skip", numbers };
  }
  if (/^\/done$/i.test(reply)) return { name: "done" };
  return undefined;
}

function isWord(reply: string, words: readonly string[]): boolean {
  return words.includes(reply.trim().toLowerCase().replace(/[.!¡]+$/u, ""));
}

/** The schema title of the array or object at `path`, else its property name. */
function titleOfPath(schema: LoadedSchema, path: FieldPath): string {
  let node: unknown = schema.schema;
  let last = "";
  for (const raw of path.split("/").slice(1)) {
    if (!isNode(node)) {
      node = undefined;
      break;
    }
    if (isIndexSegment(raw) && isNode(node["items"])) {
      node = node["items"];
    } else {
      const name = unescapeSegment(raw);
      node = isNode(node["properties"]) ? node["properties"][name] : undefined;
      last = name;
    }
  }
  if (isNode(node) && typeof node["title"] === "string" && node["title"] !== "") return node["title"];
  return last === "" ? path : last;
}

/** "Tours 2" for an item of an array that has more than one item, else "". */
function itemPrefix(session: Session, schema: LoadedSchema, path: FieldPath): string {
  const segments = path.split("/").slice(1);
  const parts: string[] = [];
  segments.forEach((segment, i) => {
    if (!isIndexSegment(segment)) return;
    const arrayPath = `/${segments.slice(0, i).join("/")}`;
    if ((session.arrays[arrayPath] ?? 1) > 1) {
      parts.push(`${titleOfPath(schema, arrayPath)} ${Number(segment) + 1}`);
    }
  });
  return parts.join(" / ");
}

/** Run one interview from an empty session to approved, exported files. */
export async function runInterview(options: RunInterviewOptions): Promise<InterviewResult> {
  const { schema, provider, io } = options;
  const m = messagesFor(options.language);
  const now = options.now ?? ((): string => new Date().toISOString());
  const baseName = options.baseName ?? "interview";

  let session = createSession(schema, {
    language: options.language,
    ...(options.documents ? { documents: options.documents } : {}),
  });
  /** Optional fields already shown once. */
  const optionalAsked = new Set<FieldPath>();
  /** "path:count" of arrays where the person said there is no other item. */
  const declinedArrays = new Set<string>();
  /** Fields the person chose to change at the summary. Asked even when optional. */
  const forced = new Set<FieldPath>();
  let optionalIntroShown = false;

  const infoMap = (): Map<FieldPath, FieldInfo> => new Map(schema.fields(session).map((f) => [f.path, f]));

  async function ask(): Promise<string> {
    const line = await io.read(m.prompt);
    if (line === null) throw new Stop("input-ended");
    const text = line.trim();
    if (text.toLowerCase() === "/quit") throw new Stop("quit");
    return text;
  }

  function buildQuestion(path: FieldPath, infos: Map<FieldPath, FieldInfo>): Question {
    const hint = infos.get(path)?.hint ?? {};
    const language = hint.language ?? session.language;
    const question: Question = { path, kind: "ask", language };
    if (hint.question !== undefined) question.hint = pickText(hint.question, language);
    if (hint.examples !== undefined) question.examples = pickText(hint.examples, language);
    return question;
  }

  function describe(q: Question, n: number, infos: Map<FieldPath, FieldInfo>): string[] {
    const info = infos.get(q.path);
    const label = info?.title ?? info?.name ?? q.path;
    const where = itemPrefix(session, schema, q.path);
    const tag = where === "" ? "" : `[${where}] `;
    const pad = "   ";
    const state = session.fields[q.path];

    if (q.kind === "confirm" && q.proposed) {
      const p = q.proposed;
      const value = displayValue(p.value);
      const text =
        p.source.kind === "document"
          ? m.confirmDocument(value, session.documents[p.source.turn]?.name ?? "document", p.source.quote)
          : m.confirmInferred(value, p.source.quote, p.assumption);
      return [`${n}. ${tag}${label}`, pad + text];
    }

    const lines = [`${n}. ${tag}${q.hint ?? label}`];
    // An empty field is flagged by the whole-record check only because it is required. Ask it plainly.
    if (q.kind === "fix-invalid" && state !== undefined && state.status !== "empty") {
      lines.push(pad + (q.invalidBy === "rule" ? m.fixRule : m.fixValue));
      if (state.status === "confirmed") lines.push(pad + m.currentValue(displayValue(state.value)));
    }
    if (q.examples !== undefined && q.examples.length > 0) lines.push(pad + m.examples(q.examples));
    return lines;
  }

  /** The person picks which of two answers is right. Code applies the choice. */
  async function settleConflicts(questions: Question[]): Promise<void> {
    const infos = infoMap();
    for (const q of questions) {
      const state = session.fields[q.path];
      if (state?.status !== "conflict") continue;
      const info = infos.get(q.path);
      const where = itemPrefix(session, schema, q.path);
      io.write(m.conflictTitle(`${where === "" ? "" : `${where} / `}${info?.title ?? info?.name ?? q.path}`));
      io.write(m.conflictOption(1, displayValue(state.kept.value), state.kept.source.quote));
      io.write(m.conflictOption(2, displayValue(state.incoming.value), state.incoming.source.quote));
      io.write(m.conflictPick);
      for (;;) {
        const choice = await ask();
        if (choice === "1" || choice === "2") {
          session = resolveConflict(session, q.path, choice === "1" ? "kept" : "incoming");
          break;
        }
        io.write(m.conflictPick);
      }
    }
  }

  const optionalCandidates = (): FieldPath[] =>
    schema
      .fields(session)
      .filter((f) => !f.required && session.fields[f.path]?.status === "empty" && !optionalAsked.has(f.path))
      .map((f) => f.path);

  /** One turn: show the questions, read one reply, apply it. */
  async function turn(questions: Question[], optional: boolean): Promise<void> {
    const infos = infoMap();
    session = beginTurn(session, questions.map((q) => q.path));
    questions.forEach((q, i) => describe(q, i + 1, infos).forEach((line) => io.write(line)));

    const reply = await ask();
    if (reply === "") return;

    const command = parseCommand(reply);
    if (command?.name === "skip") {
      const chosen =
        command.numbers.length === 0
          ? questions
          : questions.filter((_, i) => command.numbers.includes(i + 1));
      if (chosen.length === 0) {
        io.write(m.unknownCommand("/skip"));
        return;
      }
      for (const q of chosen) session = skip(session, q.path);
      return;
    }
    if (command?.name === "done") {
      if (!optional) {
        io.write(m.nothingOptional);
        return;
      }
      for (const path of optionalCandidates()) optionalAsked.add(path);
      return;
    }
    const unknown = /^\/[a-z]+(?=\s|$)/i.exec(reply);
    if (unknown) {
      io.write(m.unknownCommand(unknown[0]));
      return;
    }

    session = recordReply(session, reply);
    const outcome = await extract({ provider, schema, session, reply });
    session = outcome.session;
    if (outcome.result.malformed) io.write(m.couldNotRead);
  }

  /** Paths of arrays of objects, such as "/tours". */
  function arrayPaths(): FieldPath[] {
    const found = new Set<FieldPath>();
    for (const info of schema.fields(session)) {
      const segments = info.path.split("/").slice(1);
      segments.forEach((segment, i) => {
        if (isIndexSegment(segment)) found.add(`/${segments.slice(0, i).join("/")}`);
      });
    }
    return [...found].sort();
  }

  /** Ask "another one?" for each array of objects. Returns true when an item was added. */
  async function offerAnotherItem(): Promise<boolean> {
    for (const arrayPath of arrayPaths()) {
      const key = `${arrayPath}:${session.arrays[arrayPath] ?? 1}`;
      if (declinedArrays.has(key)) continue;
      io.write(m.anotherItem(titleOfPath(schema, arrayPath)));
      const reply = await ask();
      if (isWord(reply, m.yes)) {
        session = addItem(session, schema, arrayPath);
        return true;
      }
      declinedArrays.add(key);
    }
    return false;
  }

  const rowLabel = (row: SummaryRow): string => {
    const where = itemPrefix(session, schema, row.path);
    return where === "" ? row.label : `${where} / ${row.label}`;
  };

  try {
    for (;;) {
      session = checkRecord(session, schema);
      const plan = next({ session, schema });

      if (plan.step === "ask") {
        const conflicts = plan.questions.filter((q) => q.kind === "resolve-conflict");
        if (conflicts.length > 0) {
          await settleConflicts(conflicts);
          continue;
        }
        for (const q of plan.questions) forced.delete(q.path);
        await turn(plan.questions, false);
        continue;
      }

      if (session.step !== "approval") {
        throw new Error("the interview cannot reach approval: the record check still reports problems");
      }

      const infos = infoMap();
      const forcedOpen = [...forced].filter((p) => session.fields[p]?.status === "empty");
      forced.clear();
      if (forcedOpen.length > 0) {
        for (const path of forcedOpen.slice(3)) forced.add(path);
        await turn(forcedOpen.slice(0, 3).map((p) => buildQuestion(p, infos)), false);
        continue;
      }

      const optional = optionalCandidates().slice(0, QUESTIONS_PER_OPTIONAL_TURN);
      if (optional.length > 0) {
        if (!optionalIntroShown) {
          io.write(m.optionalIntro);
          optionalIntroShown = true;
        }
        for (const path of optional) optionalAsked.add(path);
        await turn(optional.map((p) => buildQuestion(p, infos)), true);
        continue;
      }

      if (await offerAnotherItem()) continue;

      const built = buildSummary(session, schema);
      if (!built.ok) throw new Error(`cannot summarize, open fields: ${built.fields.join(", ")}`);
      const rows = built.summary.rows;
      io.write(m.summaryTitle);
      rows.forEach((row, i) => {
        const value = row.status === "skipped" ? m.skippedValue : displayValue(row.value);
        io.write(`${i + 1}. ${rowLabel(row)}: ${value}`);
      });
      io.write(m.approvePrompt);

      if (isWord(await ask(), m.yes)) {
        session = approveSession(session, schema, now());
        const stamp = (session.approval?.at ?? now()).replace(/[:.]/g, "-");
        const json = `${toJson(session, schema)}\n`;
        const markdown = toMarkdown(session, schema);
        const files = [
          await options.saveFile(`${baseName}-${stamp}.json`, json),
          await options.saveFile(`${baseName}-${stamp}.md`, markdown),
        ];
        for (const file of files) io.write(m.saved(file));
        return { status: "exported", files, session };
      }

      io.write(m.changePrompt);
      const pick = Number((await ask()).trim());
      const row = Number.isInteger(pick) ? rows[pick - 1] : undefined;
      if (row !== undefined) {
        session = reopen(session, row.path);
        forced.add(row.path);
      }
    }
  } catch (error) {
    if (error instanceof Stop) {
      io.write(m.ended);
      return { status: "aborted", reason: error.reason, session };
    }
    throw error;
  }
}
