import {
  next,
  pickText,
  type LoadedSchema,
  type Question,
  type Session,
} from "@totophetbot/skeleton";
import { oneLine } from "../export/listing.js";
import { LABELS, languageOf, type Lang } from "../labels.js";
import { displayValue, fieldKey, fieldName } from "./fields.js";

// Question framing per language. The skeleton planner decides which fields to ask and resolves
// each `x-interview` hint and example list with `pickText`. This file only turns a planner
// `Question` into the words the person reads, using the session language. It never writes a value.

interface Phrases {
  /** Prefix for a question about a later tour, so the person knows which one is meant. */
  tourPrefix: (n: number, name?: string) => string;
  examples: (items: readonly string[]) => string;
  askFallback: (label: string) => string;
  confirmRead: (origin: "reply" | "document", quote: string, value: string, label: string) => string;
  assumption: (text: string) => string;
  confirmAsk: string;
  conflict: (label: string, kept: string, incoming: string) => string;
  invalidValue: (label: string) => string;
  invalidRule: (label: string) => string;
  groupRule: (max: string, min: string) => string;
}

const quoted = (text: string): string => `"${oneLine(text)}"`;
const withoutFinalStop = (text: string): string => oneLine(text).replace(/[.\s]+$/, "");

const en: Phrases = {
  tourPrefix: (n, name) => (name ? `Tour ${n} (${name}): ` : `Tour ${n}: `),
  examples: (items) => `For example: ${items.map(quoted).join(" or ")}.`,
  askFallback: (label) => `Please tell me the ${label}.`,
  confirmRead: (origin, quote, value, label) =>
    origin === "document"
      ? `I found ${quoted(quote)} in the information you gave me. I read it as ${value} for ${label}.`
      : `You said ${quoted(quote)}. I read that as ${value} for ${label}.`,
  assumption: (text) => `I assumed: ${withoutFinalStop(text)}.`,
  confirmAsk: "Is that right, or what is the correct value?",
  conflict: (label, kept, incoming) =>
    `You gave me two different answers for ${label}: ${kept} and ${incoming}. Which one is right?`,
  invalidValue: (label) => `I could not use that answer for ${label}. Please try again.`,
  invalidRule: (label) => `Your answer for ${label} does not fit with your other answers.`,
  groupRule: (max, min) =>
    `The largest group (${max}) is smaller than the smallest group (${min}). Which number is wrong? Tell me the right numbers.`,
};

const es: Phrases = {
  tourPrefix: (n, name) => (name ? `Tour ${n} (${name}): ` : `Tour ${n}: `),
  examples: (items) => `Por ejemplo: ${items.map(quoted).join(" o ")}.`,
  askFallback: (label) => `Por favor, dígame: ${label}.`,
  confirmRead: (origin, quote, value, label) =>
    origin === "document"
      ? `Encontré ${quoted(quote)} en la información que me dio. Lo entendí como ${value} para ${label}.`
      : `Usted dijo ${quoted(quote)}. Lo entendí como ${value} para ${label}.`,
  assumption: (text) => `Mi suposición: ${withoutFinalStop(text)}.`,
  confirmAsk: "¿Es correcto, o cuál es el valor correcto?",
  conflict: (label, kept, incoming) =>
    `Me dio dos respuestas distintas para ${label}: ${kept} y ${incoming}. ¿Cuál es la correcta?`,
  invalidValue: (label) => `No pude usar esa respuesta para ${label}. Inténtelo de nuevo.`,
  invalidRule: (label) => `Su respuesta para ${label} no concuerda con sus otras respuestas.`,
  groupRule: (max, min) =>
    `El grupo más grande (${max}) es menor que el grupo más pequeño (${min}). ¿Cuál número está mal? Dígame los números correctos.`,
};

const PHRASES: Record<Lang, Phrases> = { en, es };

function tourPrefix(path: string, session: Session, p: Phrases): string {
  const match = /^\/tours\/(\d+)\//.exec(path);
  if (!match || (session.arrays["/tours"] ?? 1) < 2) return "";
  const index = Number(match[1]);
  const state = session.fields[`/tours/${index}/name`];
  const name =
    !path.endsWith("/name") && state?.status === "confirmed" && typeof state.value === "string"
      ? oneLine(state.value)
      : undefined;
  return p.tourPrefix(index + 1, name);
}

/** "Largest group smaller than smallest group": both numbers are shown so the person can pick. */
function groupRuleText(question: Question, session: Session, p: Phrases, lang: Lang): string | undefined {
  if (fieldKey(question.path) !== "tours/maxGroup") return undefined;
  const max = session.fields[question.path];
  const min = session.fields[question.path.replace(/\/maxGroup$/, "/minGroup")];
  if (!max || max.status !== "confirmed" || !min || min.status !== "confirmed") return undefined;
  if (typeof max.value !== "number" || typeof min.value !== "number") return undefined;
  return p.groupRule(LABELS[lang].people(max.value), LABELS[lang].people(min.value));
}

/**
 * The words for one planner question, in the session language. The hint and examples come from
 * the schema's `x-interview` through the planner, already resolved by `pickText`. Fixed phrases
 * come from this file and are resolved the same way, so "es-EC" reads as Spanish.
 */
export function frameQuestion(question: Question, session: Session): string {
  const lang = languageOf(session.language);
  const p = pickText<Phrases>(PHRASES, session.language);
  const label = fieldName(question.path, lang);
  const prefix = tourPrefix(question.path, session, p);

  const ask = (): string => {
    const hint = question.hint ?? p.askFallback(label);
    return question.examples && question.examples.length > 0 ? `${hint} ${p.examples(question.examples)}` : hint;
  };

  switch (question.kind) {
    case "ask":
      return prefix + ask();

    case "confirm": {
      const proposed = question.proposed;
      if (!proposed) return prefix + ask();
      const parts = [
        p.confirmRead(
          proposed.source.kind,
          proposed.source.quote,
          displayValue(question.path, proposed.value, lang),
          label,
        ),
      ];
      if (proposed.assumption) parts.push(p.assumption(proposed.assumption));
      parts.push(p.confirmAsk);
      return prefix + parts.join(" ");
    }

    case "resolve-conflict": {
      const state = session.fields[question.path];
      if (!state || state.status !== "conflict") return prefix + ask();
      return (
        prefix +
        p.conflict(
          label,
          displayValue(question.path, state.kept.value, lang),
          displayValue(question.path, state.incoming.value, lang),
        )
      );
    }

    case "fix-invalid": {
      if (question.invalidBy === "rule") {
        const group = groupRuleText(question, session, p, lang);
        if (group) return prefix + group;
        return `${prefix}${p.invalidRule(label)} ${ask()}`;
      }
      return `${prefix}${p.invalidValue(label)} ${ask()}`;
    }
  }
}

export interface FramedQuestion {
  path: string;
  kind: Question["kind"];
  /** What the person reads. */
  text: string;
  /** The planner question it came from, for buttons that need the value or the kind. */
  question: Question;
}

export type FramedPlan = { step: "ask"; questions: FramedQuestion[] } | { step: "approval" };

/** Ask the skeleton planner what comes next and frame each question in the session language. */
export function frameTurn(session: Session, schema: LoadedSchema, batchSize?: number): FramedPlan {
  const plan = next({ session, schema, ...(batchSize === undefined ? {} : { batchSize }) });
  if (plan.step === "approval") return { step: "approval" };
  return {
    step: "ask",
    questions: plan.questions.map((question) => ({
      path: question.path,
      kind: question.kind,
      text: frameQuestion(question, session),
      question,
    })),
  };
}
