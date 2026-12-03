import type { FieldPath, Session } from "@totophetbot/skeleton";
import { displayValue, oneLine } from "./fields.js";
import type { FramedQuestion } from "./questions.js";

// A proposed ingredient amount and unit are shown as one card, next to the person's own words
// ("un puñito"). The card only groups what the planner already asked: it never writes a value.
// Confirming the card confirms the proposed paths in it, one by one, with the skeleton's own
// `confirm`. Skipping it skips each path in it.

const AMOUNT_PATH = /^(\/recipe\/ingredients\/\d+)\/(amount|unit)$/;

export interface AmountCard {
  kind: "amount";
  /** The ingredient, for example "/recipe/ingredients/1". */
  base: string;
  /** Path of the first question in the card. Used as the React key. */
  key: FieldPath;
  /** The ingredient's 1-based number. */
  n: number;
  /** The ingredient's confirmed name, if any. */
  name?: string;
  /** The exact words the person used for the amount, if they were stored. */
  words?: string;
  /** The amount as stored or proposed. */
  amount?: string;
  /** The unit as stored or proposed. */
  unit?: string;
  /** What the model assumed in order to propose the value. */
  assumption?: string;
  /** The proposed paths this card confirms. */
  confirmPaths: FieldPath[];
  /** Every path this card covers, for Skip. */
  paths: FieldPath[];
}

export type QuestionItem = { kind: "question"; question: FramedQuestion } | AmountCard;

function textOf(state: Session["fields"][string] | undefined): string | undefined {
  if (state === undefined || (state.status !== "confirmed" && state.status !== "proposed")) return undefined;
  const text = displayValue(state.value);
  return text === "" ? undefined : text;
}

/**
 * Turn the planner's questions into screen items. The "confirm" questions for the amount and the
 * unit of the same ingredient become one `AmountCard`, placed where the first of them was. Every
 * other question stays a plain question, in its order.
 */
export function groupQuestions(questions: readonly FramedQuestion[], session: Session): QuestionItem[] {
  const items: QuestionItem[] = [];
  const cards = new Map<string, AmountCard>();

  for (const question of questions) {
    const match = question.kind === "confirm" ? AMOUNT_PATH.exec(question.path) : null;
    const base = match?.[1];
    if (base === undefined) {
      items.push({ kind: "question", question });
      continue;
    }

    let card = cards.get(base);
    if (card === undefined) {
      const n = Number(/\d+$/.exec(base)?.[0] ?? "0") + 1;
      const nameState = session.fields[`${base}/name`];
      const name = nameState?.status === "confirmed" && typeof nameState.value === "string" ? oneLine(nameState.value) : "";
      const words = textOf(session.fields[`${base}/original_words`]);
      const amount = textOf(session.fields[`${base}/amount`]);
      const unit = textOf(session.fields[`${base}/unit`]);
      card = {
        kind: "amount",
        base,
        key: question.path,
        n,
        confirmPaths: [],
        paths: [],
        ...(name === "" ? {} : { name }),
        ...(words === undefined ? {} : { words }),
        ...(amount === undefined ? {} : { amount }),
        ...(unit === undefined ? {} : { unit }),
      };
      cards.set(base, card);
      items.push(card);
    }

    card.confirmPaths.push(question.path);
    card.paths.push(question.path);
    const assumption = question.question.proposed?.assumption;
    if (assumption !== undefined && card.assumption === undefined) card.assumption = oneLine(assumption);
  }
  return items;
}

/** The amount and the unit as one phrase, for example "2 tablespoons". Undefined when neither is known. */
export function amountPhrase(card: Pick<AmountCard, "amount" | "unit">): string | undefined {
  const parts = [card.amount, card.unit].filter((p): p is string => p !== undefined);
  return parts.length === 0 ? undefined : parts.join(" ");
}
