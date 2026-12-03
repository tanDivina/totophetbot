"use client";

import { useState, type FormEvent } from "react";
import { COPY } from "../../src/web/copy.js";
import type { ReadSourcesInput } from "../../src/web/read-sources.js";
import type { SourcesState } from "../../src/web/sources.js";
import { Hero } from "./Hero";
import { CheckIcon, CrossIcon } from "./Icons";

interface Props {
  sources: SourcesState;
  /** An interview exists in this browser. */
  hasSession: boolean;
  busy: boolean;
  onRead: (input: ReadSourcesInput) => void;
  onContinue: () => void;
}

/** The first screen: the repo link and the rules. Both are optional. */
export function Sources({ sources, hasSession, busy, onRead, onContinue }: Props) {
  const [repoUrl, setRepoUrl] = useState(sources.repoUrlInput);
  const [mode, setMode] = useState<"paste" | "url">(sources.rulesMode);
  const [rulesText, setRulesText] = useState(sources.rulesText);
  const [rulesUrl, setRulesUrl] = useState(sources.rulesUrl);

  const rulesGiven = mode === "paste" ? rulesText.trim() !== "" : rulesUrl.trim() !== "";
  const nothingGiven = repoUrl.trim() === "" && !rulesGiven;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    onRead({
      repoUrl,
      rules: mode === "paste" ? { mode: "paste", text: rulesText } : { mode: "url", url: rulesUrl },
    });
  }

  return (
    <>
      <Hero />
      <h1 className="page-title">{COPY.sourcesTitle}</h1>
      <p className="lead">{COPY.sourcesIntro}</p>

      {hasSession && sources.messages.length === 0 ? (
        <section className="card" aria-labelledby="progress-title">
          <h2 className="export-title" id="progress-title">
            {COPY.inProgressTitle}
          </h2>
          <p className="small muted">{COPY.inProgressNote}</p>
          <div className="actions">
            <button type="button" className="button secondary" disabled={busy} onClick={onContinue}>
              {COPY.resume}
            </button>
          </div>
        </section>
      ) : null}

      <form className="form" onSubmit={submit}>
        <div className="field">
          <label className="field-label" htmlFor="repo-url">
            {COPY.repoLabel}
          </label>
          <p className="small muted" id="repo-hint">
            {COPY.repoHint}
          </p>
          <input
            id="repo-url"
            className="input"
            type="text"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="off"
            aria-describedby="repo-hint"
            value={repoUrl}
            readOnly={busy}
            onChange={(event) => setRepoUrl(event.target.value)}
          />
        </div>

        <fieldset className="field fieldset">
          <legend className="field-label">{COPY.rulesLabel}</legend>
          <div className="segmented wide-segmented" role="group" aria-label={COPY.rulesLabel}>
            <button type="button" aria-pressed={mode === "paste"} disabled={busy} onClick={() => setMode("paste")}>
              {COPY.rulesPaste}
            </button>
            <button type="button" aria-pressed={mode === "url"} disabled={busy} onClick={() => setMode("url")}>
              {COPY.rulesUrl}
            </button>
          </div>

          {mode === "paste" ? (
            <div className="field">
              <label className="field-label light" htmlFor="rules-text">
                {COPY.rulesTextLabel}
              </label>
              <p className="small muted" id="rules-text-hint">
                {COPY.rulesTextHint}
              </p>
              <textarea
                id="rules-text"
                className="input area"
                rows={8}
                aria-describedby="rules-text-hint"
                value={rulesText}
                readOnly={busy}
                onChange={(event) => setRulesText(event.target.value)}
              />
            </div>
          ) : (
            <div className="field">
              <label className="field-label light" htmlFor="rules-url">
                {COPY.rulesUrlLabel}
              </label>
              <p className="small muted" id="rules-url-hint">
                {COPY.rulesUrlHint}
              </p>
              <input
                id="rules-url"
                className="input"
                type="text"
                inputMode="url"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
                aria-describedby="rules-url-hint"
                value={rulesUrl}
                readOnly={busy}
                onChange={(event) => setRulesUrl(event.target.value)}
              />
            </div>
          )}
        </fieldset>

        <div className="actions">
          <button type="submit" className="button primary" disabled={busy} aria-busy={busy}>
            {busy ? COPY.reading : nothingGiven ? COPY.startWithout : COPY.readSources}
          </button>
        </div>
        {busy ? (
          <p className="small muted" role="status">
            {COPY.readingNote}
          </p>
        ) : null}
      </form>

      {sources.messages.length > 0 ? (
        <section aria-labelledby="results-title">
          <h2 className="section-title" id="results-title">
            {COPY.resultsTitle}
          </h2>
          <ul className="messages" aria-live="polite">
            {sources.messages.map((message, index) => (
              <li className={`message ${message.tone}`} key={`${index}-${message.text}`}>
                {message.tone === "ok" ? <CheckIcon /> : <CrossIcon />}
                <span>{message.text}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {hasSession && !busy && sources.messages.length > 0 ? (
        <div className="actions">
          <button type="button" className="button primary" onClick={onContinue}>
            {COPY.continueInterview}
          </button>
        </div>
      ) : null}
    </>
  );
}
