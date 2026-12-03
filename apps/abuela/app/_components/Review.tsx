"use client";

import { useMemo } from "react";
import type { FieldPath, Session, Summary } from "@totophetbot/skeleton";
import { labelsFor, type Lang } from "../../src/labels.js";
import { buildExports } from "../../src/web/exports.js";
import { abuelaSchema } from "../../src/web/schema.js";
import type { Strings } from "../../src/web/strings.js";
import { AnswerGroups } from "./AnswerGroups";
import { ExportCard } from "./ExportCard";
import { CheckIcon } from "./Icons";
import { RecipeCardView } from "./RecipeCardView";

interface Props {
  session: Session;
  summary: Summary;
  lang: Lang;
  t: Strings;
  onChange: (path: FieldPath) => void;
  onApprove: () => void;
}

/**
 * The approval screen. The rows come from the skeleton summary, which code builds from the stored
 * answers. The recipe card and the JSON appear only while the session is approved: any change
 * removes the approval, so they disappear until the person approves again. If the export guard
 * refuses, the page shows why and no text is built.
 */
export function Review({ session, summary, lang, t, onChange, onApprove }: Props) {
  const approved = session.step === "approved";
  const bundle = useMemo(
    () => (approved ? buildExports(session, abuelaSchema, lang) : null),
    [approved, session, lang],
  );
  const labels = labelsFor(lang);

  return (
    <>
      {approved ? (
        <div className="banner success" role="status">
          <CheckIcon />
          <div>
            <h2 className="banner-title">{t.approvedTitle}</h2>
            <p>{t.approvedIntro}</p>
          </div>
        </div>
      ) : (
        <>
          <h2 className="page-title">{t.reviewTitle}</h2>
          <p className="lead">{t.reviewIntro}</p>
        </>
      )}

      {bundle === null ? null : bundle.ok ? (
        <section aria-labelledby="export-title">
          <h2 className="section-title" id="export-title">
            {t.exportTitle}
          </h2>
          <div className="stack">
            <ExportCard title={t.exportCardTitle} note={t.exportCardNote} file={bundle.card} t={t}>
              <RecipeCardView markdown={bundle.card.content} />
            </ExportCard>
            <ExportCard title={t.exportJsonTitle} note={t.exportJsonNote} file={bundle.json} t={t} />
          </div>
        </section>
      ) : (
        <p className="banner error" role="alert">
          {bundle.code === "not-approved" ? labels.errorApprovalRequired : labels.errorChangedSinceApproval}
        </p>
      )}

      <section aria-labelledby={approved ? "answers-title" : undefined}>
        {approved ? (
          <>
            <h2 className="section-title" id="answers-title">
              {t.reviewTitle}
            </h2>
            <p className="small muted">{t.approvedChangeNote}</p>
          </>
        ) : null}
        <AnswerGroups rows={summary.rows} lang={lang} t={t} onChange={onChange} />
      </section>

      {approved ? null : (
        <div className="reply-bar approve-bar">
          <div className="reply-inner">
            <button type="button" className="button primary wide" onClick={onApprove}>
              {t.approve}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
