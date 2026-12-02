import {
  pickText,
  type FieldPath,
  type LoadedSchema,
  type Question,
  type QuestionKind,
  type Session,
} from "@totophetbot/skeleton";
import { displayValue, fieldLabel } from "./rows.js";

// The words of one question. The skeleton planner decides which fields are asked and in what
// kind of question. This file only puts them in plain words from the schema hints. It reads
// the session and never changes it.

export interface FramedQuestion {
  path: FieldPath;
  kind: QuestionKind;
  /** The field's name, for example "Tagline". */
  label: string;
  /** The question itself. */
  text: string;
  examples: string[];
  /** A short second line, for example why a question is asked again. */
  note?: string;
  /** Kind "fix-invalid": the earlier answer. */
  current?: string;
  /** Kind "confirm": what was found, and where. */
  proposed?: { value: string; from: string; quote: string; assumption?: string };
}

export const FIX_VALUE_NOTE = "That answer did not fit. Please give it again.";
export const FIX_RULE_NOTE = "That answer does not fit the form. Please give it again.";

/** Where a proposed value came from, in words. */
function sourceName(session: Session, question: Question): string {
  const source = question.proposed?.source;
  if (source === undefined) return "";
  if (source.kind === "document") return session.documents[source.turn]?.name ?? "a source file";
  return "what you said";
}

export function frameQuestion(question: Question, session: Session, schema: LoadedSchema): FramedQuestion {
  const label = fieldLabel(schema, session, question.path);
  const framed: FramedQuestion = {
    path: question.path,
    kind: question.kind,
    label,
    text: question.hint ?? `Tell me about: ${label}.`,
    examples: question.examples ?? [],
  };

  switch (question.kind) {
    case "confirm": {
      framed.text = `Is this right for ${label}?`;
      const p = question.proposed;
      if (p !== undefined) {
        const proposed: NonNullable<FramedQuestion["proposed"]> = {
          value: displayValue(p.value),
          from: sourceName(session, question),
          quote: p.source.quote,
        };
        if (p.assumption !== undefined && p.assumption.trim() !== "") proposed.assumption = p.assumption;
        framed.proposed = proposed;
      }
      break;
    }
    case "resolve-conflict":
      framed.text = `You gave two different answers for ${label}. Which one is right?`;
      break;
    case "fix-invalid": {
      framed.note = question.invalidBy === "rule" ? FIX_RULE_NOTE : FIX_VALUE_NOTE;
      const state = session.fields[question.path];
      if (state?.status === "confirmed") framed.current = displayValue(state.value);
      break;
    }
    case "ask":
      break;
  }
  return framed;
}

/** A plain question for a field the planner does not ask (an optional or reopened one). */
export function plainQuestion(session: Session, schema: LoadedSchema, path: FieldPath): Question {
  const hint = schema.fields(session).find((f) => f.path === path)?.hint ?? {};
  const language = hint.language ?? session.language;
  const question: Question = { path, kind: "ask", language };
  if (hint.question !== undefined) question.hint = pickText(hint.question, language);
  if (hint.examples !== undefined) question.examples = pickText(hint.examples, language);
  return question;
}
