"use client";

import type { LoadedSchema, Session } from "@totophetbot/skeleton";
import { COPY } from "../../src/web/copy.js";
import type { Prompt } from "../../src/web/flow.js";
import type { FramedQuestion } from "../../src/web/questions.js";
import type { AnswerRow, Progress } from "../../src/web/rows.js";
import { AnswerList } from "./AnswerList";
import { QuestionCard } from "./QuestionCard";
import { ReplyBar } from "./ReplyBar";

interface Props {
  session: Session;
  schema: LoadedSchema;
  prompt: Extract<Prompt, { kind: "ask" | "optional" }>;
  progress: Progress;
  rows: readonly AnswerRow[];
  busy: boolean;
  onSend: (text: string, questions: FramedQuestion[]) => Promise<boolean>;
  onSkip: (path: string) => void;
  onConfirm: (path: string) => void;
  onResolve: (path: string, choice: "kept" | "incoming") => void;
  onNothingToAdd: (questions: FramedQuestion[]) => void;
  onChange: (path: string) => void;
}

export function Interview(props: Props) {
  const { session, schema, prompt, progress, rows, busy } = props;
  const questions = prompt.questions;
  // A batch of only conflicts is answered with the buttons. Anything else needs the reply box.
  const needsText = questions.some((q) => q.kind !== "resolve-conflict");
  const percent = progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100);

  return (
    <>
      <div className="progress">
        <p className="small muted" id="progress-text">
          {COPY.progress(progress.done, progress.total)}
        </p>
        <div
          className="progress-track"
          role="progressbar"
          aria-labelledby="progress-text"
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.done}
        >
          <div className="progress-fill" style={{ width: `${percent}%` }} />
        </div>
      </div>

      {prompt.kind === "optional" ? (
        <p className="lead">{prompt.reason === "checklist" ? COPY.checklistIntro : COPY.optionalIntro}</p>
      ) : null}

      <h2 className="section-title">{COPY.questionsHeading}</h2>
      <ol className="questions">
        {questions.map((question) => (
          <QuestionCard
            key={question.path}
            question={question}
            session={session}
            busy={busy}
            onSkip={() => props.onSkip(question.path)}
            onConfirm={() => props.onConfirm(question.path)}
            onResolve={(choice) => props.onResolve(question.path, choice)}
          />
        ))}
      </ol>

      {prompt.kind === "optional" ? (
        <div className="actions">
          <button type="button" className="button secondary" disabled={busy} onClick={() => props.onNothingToAdd(questions)}>
            {COPY.nothingToAdd}
          </button>
        </div>
      ) : null}

      {needsText ? <p className="small muted">{COPY.replyHint}</p> : null}

      {rows.length > 0 ? (
        <details className="disclosure">
          <summary>{COPY.answersSoFar(rows.length)}</summary>
          <AnswerList rows={rows} session={session} schema={schema} onChange={props.onChange} />
        </details>
      ) : null}

      {needsText ? <ReplyBar busy={busy} onSend={(text) => props.onSend(text, questions)} /> : null}
    </>
  );
}
