import type { Session } from "@totophetbot/skeleton";
import { COPY } from "../../src/web/copy.js";
import type { FramedQuestion } from "../../src/web/questions.js";
import { displayValue } from "../../src/web/rows.js";

interface Props {
  question: FramedQuestion;
  session: Session;
  busy: boolean;
  onSkip: () => void;
  onConfirm: () => void;
  onResolve: (choice: "kept" | "incoming") => void;
}

/** One question: its words, and the buttons that fit its kind. Free text goes in the reply box. */
export function QuestionCard({ question, session, busy, onSkip, onConfirm, onResolve }: Props) {
  const state = session.fields[question.path];

  if (question.kind === "resolve-conflict" && state?.status === "conflict") {
    const options = [
      { choice: "kept" as const, when: COPY.conflictEarlier, side: state.kept },
      { choice: "incoming" as const, when: COPY.conflictLater, side: state.incoming },
    ];
    return (
      <li className="card question" data-kind={question.kind}>
        <p className="question-label">{question.label}</p>
        <p className="question-text">{question.text}</p>
        <div className="choices">
          {options.map(({ choice, when, side }) => (
            <button type="button" key={choice} className="choice" disabled={busy} onClick={() => onResolve(choice)}>
              <span className="choice-when">{when}</span>
              <span className="choice-value">{displayValue(side.value)}</span>
              <span className="choice-quote">&ldquo;{side.source.quote}&rdquo;</span>
            </button>
          ))}
        </div>
      </li>
    );
  }

  return (
    <li className="card question" data-kind={question.kind}>
      <p className="question-label">{question.label}</p>
      <p className="question-text">{question.text}</p>
      {question.note ? <p className="small muted">{question.note}</p> : null}
      {question.current !== undefined ? <p className="small muted">{COPY.currentAnswer(question.current)}</p> : null}

      {question.proposed ? (
        <div className="found">
          <p className="found-value">{question.proposed.value}</p>
          <p className="small muted">{COPY.confirmFrom(question.proposed.from)}</p>
          <p className="small muted found-quote">&ldquo;{question.proposed.quote}&rdquo;</p>
          {question.proposed.assumption ? (
            <p className="small muted">{COPY.confirmAssumption(question.proposed.assumption)}</p>
          ) : null}
        </div>
      ) : null}

      {question.examples.length > 0 ? (
        <p className="small muted">
          {COPY.examplePrefix} {question.examples.join("; ")}
        </p>
      ) : null}
      {question.kind === "confirm" ? <p className="small muted">{COPY.confirmOrType}</p> : null}

      <div className="actions">
        {question.kind === "confirm" ? (
          <button type="button" className="button primary" disabled={busy} onClick={onConfirm}>
            {COPY.confirmYes}
          </button>
        ) : null}
        <button type="button" className="button quiet" disabled={busy} onClick={onSkip}>
          {COPY.skip}
        </button>
      </div>
    </li>
  );
}
