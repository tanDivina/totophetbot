"use client";

import { useMemo } from "react";
import type { LoadedSchema, Session, Summary } from "@totophetbot/skeleton";
import type { ChecklistItem } from "../../src/checklist/index.js";
import { COPY } from "../../src/web/copy.js";
import { buildExports } from "../../src/web/exports.js";
import type { ChecklistState, DraftState } from "../../src/web/sources.js";
import { AnswerList } from "./AnswerList";
import { Checklist } from "./Checklist";
import { Draft } from "./Draft";
import { ExportCard } from "./ExportCard";
import { CheckIcon } from "./Icons";

interface Props {
  session: Session;
  schema: LoadedSchema;
  summary: Summary;
  checklist: readonly ChecklistItem[];
  checklistState: ChecklistState;
  /** The draft written from this approval, or null. */
  draft: DraftState | null;
  busy: boolean;
  onChange: (path: string) => void;
  onApprove: () => void;
  onWriteDraft: () => void;
  onSaveDraftText: (text: string) => void;
  onToggleKeep: (key: string) => void;
}

/**
 * The review screen. The answers come from the skeleton summary, which code builds from the
 * stored answers. The checklist is built by code from the confirmed answers and the repo facts.
 * The story draft and the exports appear only while the session is approved: any change removes
 * the approval, and they disappear until the person approves again.
 */
export function Review(props: Props) {
  const { session, schema, summary, checklist, checklistState, draft, busy } = props;
  const approved = session.step === "approved";
  const bundle = useMemo(
    () => (approved ? buildExports({ session, schema, draft, checklist }) : null),
    [approved, session, schema, draft, checklist],
  );

  const checklistSection = <Checklist items={checklist} state={checklistState} session={session} schema={schema} />;
  const answers = <AnswerList rows={summary.rows} session={session} schema={schema} onChange={props.onChange} />;

  if (!approved) {
    return (
      <>
        <h1 className="page-title">{COPY.reviewTitle}</h1>
        <p className="lead">{COPY.reviewIntro}</p>
        {answers}
        {checklistSection}
        <div className="reply-bar approve-bar">
          <div className="reply-inner">
            <button type="button" className="button primary wide" onClick={props.onApprove}>
              {COPY.approve}
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="banner success" role="status">
        <CheckIcon />
        <div>
          <h1 className="banner-title">{COPY.approvedTitle}</h1>
          <p>{COPY.approvedIntro}</p>
        </div>
      </div>

      <Draft
        session={session}
        schema={schema}
        draft={draft}
        busy={busy}
        onWrite={props.onWriteDraft}
        onSaveText={props.onSaveDraftText}
        onToggleKeep={props.onToggleKeep}
      />

      {bundle === null ? null : bundle.ok ? (
        <section aria-labelledby="export-title">
          <h2 className="section-title" id="export-title">
            {COPY.exportTitle}
          </h2>
          {bundle.flagsLeft > 0 ? (
            <p className="banner error" role="status">
              {COPY.exportHeld} {COPY.flagsLeft(bundle.flagsLeft)}
            </p>
          ) : (
            <p className="small muted">{COPY.exportDraftUse(bundle.draftSections)}</p>
          )}
          <div className="stack">
            {bundle.markdown ? (
              <ExportCard title={COPY.exportMarkdownTitle} note={COPY.exportMarkdownNote} file={bundle.markdown} />
            ) : null}
            {bundle.checklist ? (
              <ExportCard title={COPY.exportChecklistTitle} note={COPY.exportChecklistNote} file={bundle.checklist} />
            ) : null}
            <ExportCard title={COPY.exportJsonTitle} note={COPY.exportJsonNote} file={bundle.json} />
          </div>
        </section>
      ) : (
        <p className="banner error" role="alert">
          {COPY.exportBlocked}
        </p>
      )}

      {checklistSection}

      <section aria-labelledby="answers-title">
        <h2 className="section-title" id="answers-title">
          {COPY.reviewTitle}
        </h2>
        <p className="small muted">{COPY.approvedChangeNote}</p>
        {answers}
      </section>
    </>
  );
}
