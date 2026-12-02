"use client";

import { useMemo, useState } from "react";
import { buildRecord, type LoadedSchema, type Session } from "@totophetbot/skeleton";
import { COPY } from "../../src/web/copy.js";
import type { DraftState } from "../../src/web/sources.js";
import {
  FLAG_KIND_LABEL,
  flagKey,
  highlightSegments,
  runClaimCheck,
  sentenceAround,
  unacknowledged,
} from "../../src/web/story.js";
import { CheckIcon, FlagIcon } from "./Icons";

interface Props {
  session: Session;
  schema: LoadedSchema;
  /** The draft written from this approval, or null when there is none. */
  draft: DraftState | null;
  busy: boolean;
  onWrite: () => void;
  onSaveText: (text: string) => void;
  onToggleKeep: (key: string) => void;
}

/**
 * The story draft, with the claim check. The check is pure code: it runs on the draft text and
 * the approved record, every time the text changes. Flagged tokens are marked inline and listed
 * above the draft, each with a Keep button.
 */
export function Draft({ session, schema, draft, busy, onWrite, onSaveText, onToggleKeep }: Props) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [confirmingRewrite, setConfirmingRewrite] = useState(false);

  const record = useMemo(() => buildRecord(session), [session]);
  const flags = useMemo(() => (draft ? runClaimCheck(draft.text, record, schema).flags : []), [draft, record, schema]);
  const segments = useMemo(() => (draft ? highlightSegments(draft.text, flags) : []), [draft, flags]);

  return (
    <section aria-labelledby="draft-title">
      <h2 className="section-title" id="draft-title">
        {COPY.draftTitle}
      </h2>

      {draft === null ? (
        <>
          <p className="muted">{COPY.draftIntro}</p>
          <div className="actions">
            <button type="button" className="button primary" disabled={busy} aria-busy={busy} onClick={onWrite}>
              {busy ? COPY.draftWriting : COPY.draftWrite}
            </button>
          </div>
        </>
      ) : (
        <div className="stack">
          {flags.length === 0 ? (
            <p className="banner success" role="status">
              <CheckIcon />
              <span>{COPY.draftClean}</span>
            </p>
          ) : (
            <div className="card flags-card" role="region" aria-labelledby="flags-title">
              <h3 className="export-title" id="flags-title">
                {COPY.flagsTitle}
              </h3>
              <p className="small muted">{COPY.flagsIntro}</p>
              <p className="small" role="status">
                {COPY.flagsLeft(unacknowledged(flags, draft.acknowledged).length)}
              </p>
              <ul className="flags">
                {flags.map((flag) => {
                  const key = flagKey(flag);
                  const kept = draft.acknowledged.includes(key);
                  return (
                    <li className={`flag-item${kept ? " kept" : ""}`} key={key}>
                      <div className="flag-body">
                        <p>
                          <span className="flag-kind">
                            <FlagIcon />
                            {FLAG_KIND_LABEL[flag.kind]}
                          </span>{" "}
                          <span className="flag-token">{flag.text}</span>
                        </p>
                        <p className="small muted">{sentenceAround(draft.text, flag)}</p>
                      </div>
                      <button
                        type="button"
                        className="button secondary"
                        aria-pressed={kept}
                        onClick={() => onToggleKeep(key)}
                      >
                        {kept ? COPY.flagKept : COPY.flagKeep}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {editing ? (
            <div className="field">
              <label className="field-label light" htmlFor="draft-text">
                {COPY.draftLabel}
              </label>
              <textarea
                id="draft-text"
                className="input area draft-area"
                rows={18}
                value={value}
                onChange={(event) => setValue(event.target.value)}
              />
              <div className="actions">
                <button
                  type="button"
                  className="button primary"
                  disabled={value.trim() === ""}
                  onClick={() => {
                    onSaveText(value);
                    setEditing(false);
                  }}
                >
                  {COPY.draftSave}
                </button>
                <button type="button" className="button quiet" onClick={() => setEditing(false)}>
                  {COPY.draftCancel}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="card draft-text" role="group" tabIndex={0} aria-label={COPY.draftLabel}>
                {segments.map((segment, index) =>
                  segment.flag ? (
                    <mark
                      className={`flag-mark${draft.acknowledged.includes(flagKey(segment.flag)) ? " kept" : ""}`}
                      key={index}
                    >
                      {segment.text}
                      <span className="visually-hidden">{COPY.flagMark}</span>
                    </mark>
                  ) : (
                    <span key={index}>{segment.text}</span>
                  ),
                )}
              </div>
              <div className="actions">
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  onClick={() => {
                    setValue(draft.text);
                    setEditing(true);
                  }}
                >
                  {COPY.draftEdit}
                </button>
                {confirmingRewrite ? (
                  <>
                    <button
                      type="button"
                      className="button danger"
                      disabled={busy}
                      onClick={() => {
                        setConfirmingRewrite(false);
                        onWrite();
                      }}
                    >
                      {COPY.draftRewriteConfirm}
                    </button>
                    <button type="button" className="button quiet" onClick={() => setConfirmingRewrite(false)}>
                      {COPY.draftCancel}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="button quiet"
                    disabled={busy}
                    aria-busy={busy}
                    onClick={() => (draft.edited ? setConfirmingRewrite(true) : onWrite())}
                  >
                    {busy ? COPY.draftWriting : COPY.draftRewrite}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
