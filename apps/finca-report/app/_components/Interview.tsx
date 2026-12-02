"use client";

import type { FieldPath, Session } from "@totophetbot/skeleton";
import type { Lang } from "../../src/labels.js";
import type { FramedQuestion } from "../../src/prompts/index.js";
import { VOICE_PRIVACY_NOTE } from "../../src/voice/index.js";
import type { Prompt } from "../../src/web/flow.js";
import type { AnswerRow, Progress } from "../../src/web/rows.js";
import type { Strings } from "../../src/web/strings.js";
import { AnswerSections } from "./AnswerSections";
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
  onSkip: (path: string) => void;
  onConfirm: (path: string) => void;
  onResolve: (path: string, choice: "kept" | "incoming") => void;
  onNothingToAdd: (group: FieldPath[]) => void;
  onChange: (path: string) => void;
}

export function Interview(props: Props) {
  const { session, prompt, progress, rows, lang, t, busy } = props;
  const questions = prompt.questions;
  // A batch of only conflicts is answered with the buttons. Anything else needs the answer box.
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

      <h2 className="section-title">{prompt.kind === "optional" ? t.optionalHeading : t.questionsHeading}</h2>
      <ol className="questions">
        {questions.map((question) => (
          <QuestionCard
            key={question.path}
            question={question}
            session={session}
            lang={lang}
            t={t}
            busy={busy}
            onSkip={() => props.onSkip(question.path)}
            onConfirm={() => props.onConfirm(question.path)}
            onResolve={(choice) => props.onResolve(question.path, choice)}
          />
        ))}
      </ol>

      {prompt.kind === "optional" ? (
        <div className="actions">
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={() => props.onNothingToAdd(prompt.group)}
          >
            {t.nothingToAdd}
          </button>
        </div>
      ) : null}

      {needsText ? <p className="small muted">{t.replyHint}</p> : null}
      {needsText ? (
        <p className="small muted" id="voice-privacy">
          {VOICE_PRIVACY_NOTE[lang]}
        </p>
      ) : null}

      {rows.length > 0 ? (
        <details className="disclosure">
          <summary>{t.answersSoFar(rows.length)}</summary>
          <AnswerSections rows={rows} lang={lang} t={t} onChange={props.onChange} />
        </details>
      ) : null}

      {needsText ? <ReplyBar lang={lang} t={t} busy={busy} onSend={(text) => props.onSend(text, questions)} /> : null}
    </>
  );
}
