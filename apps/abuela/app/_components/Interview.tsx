"use client";

import { useMemo } from "react";
import type { FieldPath, Session } from "@totophetbot/skeleton";
import type { Lang } from "../../src/labels.js";
import { groupQuestions } from "../../src/web/amounts.js";
import type { Prompt } from "../../src/web/flow.js";
import type { FramedQuestion } from "../../src/web/questions.js";
import type { AnswerRow, Progress } from "../../src/web/rows.js";
import type { Strings } from "../../src/web/strings.js";
import { AmountCard } from "./AmountCard";
import { AnswerGroups } from "./AnswerGroups";
import { QuestionCard } from "./QuestionCard";
import { ReplyBar } from "./ReplyBar";

interface Props {
  session: Session;
  prompt: Extract<Prompt, { kind: "ask" | "optional" }>;
  progress: Progress;
  rows: readonly AnswerRow[];
  lang: Lang;
  t: Strings;
  busy: boolean;
  onSend: (text: string, questions: FramedQuestion[]) => Promise<boolean>;
  onSkip: (paths: FieldPath[]) => void;
  onConfirm: (paths: FieldPath[]) => void;
  onResolve: (path: FieldPath, choice: "kept" | "incoming") => void;
  onNothingToAdd: (questions: FramedQuestion[]) => void;
  onChange: (path: FieldPath) => void;
}

export function Interview(props: Props) {
  const { session, prompt, progress, rows, lang, t, busy } = props;
  const questions = prompt.questions;
  const items = useMemo(() => groupQuestions(questions, session), [questions, session]);
  // A batch of only conflicts is answered with the buttons. Anything else needs the reply box.
  const needsText = questions.some((q) => q.kind !== "resolve-conflict");
  const percent = progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100);

  return (
    <>
      <div className="progress">
        <p className="small muted" id="progress-text">
          {t.progress(progress.done, progress.total)}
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

      {prompt.kind === "optional" ? <p className="lead">{t.optionalIntro}</p> : null}

      <h2 className="section-title">{t.questionsHeading}</h2>
      <ol className="questions">
        {items.map((item) =>
          item.kind === "amount" ? (
            <AmountCard
              key={item.key}
              card={item}
              t={t}
              busy={busy}
              onSkip={() => props.onSkip(item.paths)}
              onConfirm={() => props.onConfirm(item.confirmPaths)}
            />
          ) : (
            <QuestionCard
              key={item.question.path}
              question={item.question}
              session={session}
              t={t}
              busy={busy}
              onSkip={() => props.onSkip([item.question.path])}
              onConfirm={() => props.onConfirm([item.question.path])}
              onResolve={(choice) => props.onResolve(item.question.path, choice)}
            />
          ),
        )}
      </ol>

      {prompt.kind === "optional" ? (
        <div className="actions">
          <button type="button" className="button secondary" disabled={busy} onClick={() => props.onNothingToAdd(questions)}>
            {t.nothingToAdd}
          </button>
        </div>
      ) : null}

      {needsText ? <p className="small muted">{t.replyHint}</p> : null}

      {rows.length > 0 ? (
        <details className="disclosure">
          <summary>{t.answersSoFar(rows.length)}</summary>
          <AnswerGroups rows={rows} lang={lang} t={t} onChange={props.onChange} />
        </details>
      ) : null}

      {needsText ? <ReplyBar t={t} busy={busy} onSend={(text) => props.onSend(text, questions)} /> : null}
    </>
  );
}
