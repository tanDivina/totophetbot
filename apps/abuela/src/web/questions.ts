import { next, pickText, type LoadedSchema, type Question, type Session } from "@totophetbot/skeleton";
import { languageOf } from "../language.js";
import type { Lang } from "../labels.js";
import { displayValue, fieldName, oneLine } from "./fields.js";

// Question framing per language. The skeleton planner decides which fields to ask and resolves
// each `x-interview` hint and example list with `pickText`. This file only turns a planner
// `Question` into the words the person reads, using the session language. It never writes a value.

interface Phrases {
  /** Prefix for a question about one ingredient, so the person knows which one is meant. */
  ingredientPrefix: (n: number, name?: string) => string;
  examples: (items: readonly string[]) => string;
  askFallback: (label: string) => string;
  confirmRead: (origin: "reply" | "document", quote: string, value: string, label: string) => string;
  assumption: (text: string) => string;
  confirmAsk: string;
  conflict: (label: string, kept: string, incoming: string) => string;
  invalidValue: (label: string) => string;
  invalidRule: (label: string) => string;
}

const quoted = (text: string): string => `"${oneLine(text)}"`;
const withoutFinalStop = (text: string): string => oneLine(text).replace(/[.\s]+$/, "");

const en: Phrases = {
  ingredientPrefix: (n, name) => (name ? `Ingredient ${n} (${name}): ` : `Ingredient ${n}: `),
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
};

const es: Phrases = {
  ingredientPrefix: (n, name) => (name ? `Ingrediente ${n} (${name}): ` : `Ingrediente ${n}: `),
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
};

const PHRASES: Record<Lang, Phrases> = { en, es };

const INGREDIENT_PATH = /^\/recipe\/ingredients\/(\d+)\/([^/]+)$/;

/** The 1-based number and the confirmed name of the ingredient a path belongs to, if it belongs to one. */
export function ingredientOf(path: string, session: Session): { n: number; name?: string } | undefined {
  const match = INGREDIENT_PATH.exec(path);
  if (!match?.[1]) return undefined;
  const index = Number(match[1]);
  const state = session.fields[`/recipe/ingredients/${index}/name`];
  const known = state?.status === "confirmed" && typeof state.value === "string" ? oneLine(state.value) : "";
  return known === "" ? { n: index + 1 } : { n: index + 1, name: known };
}

/**
 * "Ingredient 2 (salt): " for a question about an ingredient. The name question of the only
 * ingredient needs no prefix. Every other ingredient question names its ingredient, because
 * "how much of it" has no meaning without it.
 */
export function ingredientLabel(path: string, session: Session, lang: Lang): string {
  const found = ingredientOf(path, session);
  if (found === undefined) return "";
  const isName = path.endsWith("/name");
  if (isName && (session.arrays["/recipe/ingredients"] ?? 1) < 2) return "";
  const p = PHRASES[lang];
  return p.ingredientPrefix(found.n, isName ? undefined : found.name);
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
  const prefix = ingredientLabel(question.path, session, lang);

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
        p.confirmRead(proposed.source.kind, proposed.source.quote, displayValue(proposed.value), label),
      ];
      if (proposed.assumption) parts.push(p.assumption(proposed.assumption));
      parts.push(p.confirmAsk);
      return prefix + parts.join(" ");
    }

    case "resolve-conflict": {
      const state = session.fields[question.path];
      if (!state || state.status !== "conflict") return prefix + ask();
      return (
        prefix + p.conflict(label, displayValue(state.kept.value), displayValue(state.incoming.value))
      );
    }

    case "fix-invalid": {
      if (question.invalidBy === "rule") return `${prefix}${p.invalidRule(label)} ${ask()}`;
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
