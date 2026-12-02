import {
  next,
  pickText,
  type LoadedSchema,
  type Question,
  type Session,
} from "@totophetbot/skeleton";
import { LABELS, formatNumber, isUnit, languageOf, oneLine, type Lang } from "../labels.js";
import { displayValue, fieldKey, fieldName } from "./fields.js";

// Question framing per language. The skeleton planner decides which fields to ask. This file turns
// a planner `Question` into the words the person reads, in the session language. It never writes
// a value, and the text it adds comes from the session state, never from the model.

interface Phrases {
  /** Prefix for a question about a later plot, so the person knows which one is meant. */
  plotPrefix: (n: number, name?: string) => string;
  examples: (items: readonly string[]) => string;
  askFallback: (label: string) => string;
  confirmRead: (origin: "reply" | "document", quote: string, value: string, label: string) => string;
  assumption: (text: string) => string;
  confirmAsk: string;
  conflict: (label: string, kept: string, incoming: string) => string;
  invalidValue: (label: string) => string;
  invalidRule: (label: string) => string;
  /** "Usted dijo 50 de cacao." Said before asking the unit of an amount already given. */
  amountContext: (amount: string, what?: string) => string;
  /** The plot names already given, offered when a pest or an input asks for its plot. */
  knownPlots: (names: string) => string;
}

const quoted = (text: string): string => `"${oneLine(text)}"`;
const withoutFinalStop = (text: string): string => oneLine(text).replace(/[.\s]+$/, "");

const es: Phrases = {
  plotPrefix: (n, name) => (name ? `Lote ${n} (${name}): ` : `Lote ${n}: `),
  examples: (items) => `Por ejemplo: ${items.map(quoted).join(" o ")}.`,
  askFallback: (label) => `Por favor, dígame ${label}.`,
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
  amountContext: (amount, what) => (what ? `Usted dijo ${amount} de ${what}.` : `Usted dijo ${amount}.`),
  knownPlots: (names) => `Lotes que ya me dijo: ${names}.`,
};

const en: Phrases = {
  plotPrefix: (n, name) => (name ? `Plot ${n} (${name}): ` : `Plot ${n}: `),
  examples: (items) => `For example: ${items.map(quoted).join(" or ")}.`,
  askFallback: (label) => `Please tell me ${label}.`,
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
  amountContext: (amount, what) => (what ? `You said ${amount} of ${what}.` : `You said ${amount}.`),
  knownPlots: (names) => `Plots you already told me about: ${names}.`,
};

const PHRASES: Record<Lang, Phrases> = { es, en };

/** The confirmed plot names so far, in plot order. Only plots with a confirmed name are listed. */
function plotNames(session: Session): string[] {
  const count = session.arrays["/plots"] ?? 1;
  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    const state = session.fields[`/plots/${i}/name`];
    if (state?.status === "confirmed" && typeof state.value === "string" && oneLine(state.value) !== "") {
      names.push(oneLine(state.value));
    }
  }
  return names;
}

/** "Lote 2 (lote alto): " for a question about a later plot. Empty when there is only one plot. */
function plotPrefix(path: string, session: Session, p: Phrases): string {
  const match = /^\/plots\/(\d+)\//.exec(path);
  if (!match || (session.arrays["/plots"] ?? 1) < 2) return "";
  const index = Number(match[1]);
  const state = session.fields[`/plots/${index}/name`];
  const name =
    !path.endsWith("/name") && state?.status === "confirmed" && typeof state.value === "string"
      ? oneLine(state.value)
      : undefined;
  return p.plotPrefix(index + 1, name);
}

/** The value as the person reads it. An amount carries its unit when the unit is already known. */
function shownValue(path: string, value: unknown, session: Session, lang: Lang): string {
  const key = fieldKey(path);
  if ((key === "plots/harvest/amount" || key === "inputs/amount") && typeof value === "number") {
    const unit = session.fields[path.replace(/\/amount$/, "/unit")];
    if (unit?.status === "confirmed" && isUnit(unit.value)) return LABELS[lang].formatAmount(value, unit.value);
  }
  return displayValue(path, value, lang);
}

/**
 * For the unit of a harvest or an input: what the person already said about the amount, such as
 * "Usted dijo 50 de cacao." Empty when the amount is not confirmed yet.
 */
function amountContext(path: string, session: Session, p: Phrases, lang: Lang): string | undefined {
  const key = fieldKey(path);
  if (key !== "plots/harvest/unit" && key !== "inputs/unit") return undefined;
  const amount = session.fields[path.replace(/\/unit$/, "/amount")];
  if (amount?.status !== "confirmed" || typeof amount.value !== "number") return undefined;
  const thing = session.fields[path.replace(/\/unit$/, key === "inputs/unit" ? "/name" : "/crop")];
  const what = thing?.status === "confirmed" && typeof thing.value === "string" ? oneLine(thing.value) : undefined;
  return p.amountContext(formatNumber(amount.value, lang), what);
}

/**
 * The words for one planner question, in the session language. The hint and examples come from
 * the question as given. `frameTurn` makes sure they are in the session language, see
 * `localizeQuestion`. Fixed phrases come from this file and are resolved with `pickText`, so
 * "es-PA" reads as Spanish.
 */
export function frameQuestion(question: Question, session: Session): string {
  const lang = languageOf(session.language);
  const p = pickText<Phrases>(PHRASES, session.language);
  const label = fieldName(question.path, lang);
  const prefix = plotPrefix(question.path, session, p);
  const key = fieldKey(question.path);

  const ask = (): string => {
    const hint = question.hint ?? p.askFallback(label);
    const withExamples =
      question.examples && question.examples.length > 0 ? `${hint} ${p.examples(question.examples)}` : hint;
    if (key !== "pests/plot" && key !== "inputs/plot") return withExamples;
    const known = plotNames(session);
    return known.length > 0 ? `${withExamples} ${p.knownPlots(known.join(", "))}` : withExamples;
  };

  switch (question.kind) {
    case "ask": {
      const context = amountContext(question.path, session, p, lang);
      return prefix + (context ? `${context} ${ask()}` : ask());
    }

    case "confirm": {
      const proposed = question.proposed;
      if (!proposed) return prefix + ask();
      const parts = [
        p.confirmRead(
          proposed.source.kind,
          proposed.source.quote,
          shownValue(question.path, proposed.value, session, lang),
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
          shownValue(question.path, state.kept.value, session, lang),
          shownValue(question.path, state.incoming.value, session, lang),
        )
      );
    }

    case "fix-invalid": {
      if (question.invalidBy === "rule") {
        // A unit that is missing next to an amount: say what was heard, then ask the unit.
        const context = amountContext(question.path, session, p, lang);
        if (context) return `${prefix}${context} ${ask()}`;
        return `${prefix}${p.invalidRule(label)} ${ask()}`;
      }
      return `${prefix}${p.invalidValue(label)} ${ask()}`;
    }
  }
}

/**
 * The question with its hint and examples taken from the schema in the session language.
 *
 * The planner resolves a hint with the field's own `x-interview.language` when it has one, and
 * falls back to the session language only when it has none. A schema that sets a field language
 * would then ask an English session in Spanish. Resolving here, with `pickText` and the session
 * language, keeps the question in the language the person chose whatever the schema says.
 */
export function localizeQuestion(question: Question, schema: LoadedSchema, session: Session): Question {
  const info = schema.fields(session).find((f) => f.path === question.path);
  const { hint: _hint, examples: _examples, ...rest } = question;
  const localized: Question = { ...rest, language: session.language };
  if (info?.hint.question !== undefined) localized.hint = pickText(info.hint.question, session.language);
  if (info?.hint.examples !== undefined) localized.examples = pickText(info.hint.examples, session.language);
  return localized;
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
    questions: plan.questions.map((planned) => {
      const question = localizeQuestion(planned, schema, session);
      return { path: question.path, kind: question.kind, text: frameQuestion(question, session), question };
    }),
  };
}
