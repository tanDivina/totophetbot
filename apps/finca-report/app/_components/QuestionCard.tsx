import type { Session } from "@totophetbot/skeleton";
import type { Lang } from "../../src/labels.js";
import { displayValue } from "../../src/prompts/index.js";
import type { FramedQuestion } from "../../src/prompts/index.js";
import type { Strings } from "../../src/web/strings.js";

interface Props {
  question: FramedQuestion;
  session: Session;
  lang: Lang;
  t: Strings;
  busy: boolean;
  onSkip: () => void;
  onConfirm: () => void;
  onResolve: (choice: "kept" | "incoming") => void;
}

/**
 * The report date the person picked on the start screen. It is stored as a proposal that came from
 * that screen (a document source), so the usual "I found ... in the information you gave me"
 * wording would be wrong here. The date gets its own plain question.
 */
function isStartScreenDate(question: FramedQuestion): boolean {
  return (
    question.path === "/reportDate" &&
    question.kind === "confirm" &&
    question.question.proposed?.source.kind === "document"
  );
}

/** One question: its words, and the buttons that fit its kind. Free text goes in the answer box. */
export function QuestionCard({ question, session, lang, t, busy, onSkip, onConfirm, onResolve }: Props) {
  const state = session.fields[question.path];

  if (question.kind === "resolve-conflict" && state?.status === "conflict") {
    const options = [
      { choice: "kept" as const, when: t.conflictEarlier, side: state.kept },
      { choice: "incoming" as const, when: t.conflictLater, side: state.incoming },
    ];
    return (
      <li className="card question" data-kind={question.kind}>
        <p className="question-text">{question.text}</p>
        <div className="choices">
          {options.map(({ choice, when, side }) => {
            const value = displayValue(question.path, side.value, lang);
            return (
              <button
                type="button"
                key={choice}
                className="choice"
                disabled={busy}
                onClick={() => onResolve(choice)}
              >
                <span className="choice-when">{when}</span>
                <span className="choice-value">{value}</span>
                <span className="choice-quote">&ldquo;{side.source.quote}&rdquo;</span>
              </button>
            );
          })}
        </div>
      </li>
    );
  }

  const startDate = isStartScreenDate(question);
  const proposed = question.question.proposed;
  const text = startDate && proposed ? t.dateProposal(displayValue(question.path, proposed.value, lang)) : question.text;

  return (
    <li className="card question" data-kind={question.kind}>
      <p className="question-text">{text}</p>
      {question.kind === "confirm" ? (
        <p className="muted small">{startDate ? t.confirmDateOrType : t.confirmOrType}</p>
      ) : null}
      <div className="actions">
        {question.kind === "confirm" ? (
          <button type="button" className="button primary" disabled={busy} onClick={onConfirm}>
            {startDate ? t.confirmDateYes : t.confirmYes}
          </button>
        ) : null}
        <button type="button" className="button quiet" disabled={busy} onClick={onSkip}>
          {t.skip}
        </button>
      </div>
    </li>
  );
}
