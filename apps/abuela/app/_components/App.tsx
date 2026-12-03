"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  addItem,
  approveSession,
  beginTurn,
  checkRecord,
  confirm as confirmField,
  createSession,
  reopen,
  resolveConflict,
  resume,
  serialize,
  skip,
  type FieldPath,
  type Session,
} from "@totophetbot/skeleton";
import { labelsFor, type Lang } from "../../src/labels.js";
import { languageOf } from "../../src/language.js";
import { postTurn, type ApiErrorCode } from "../../src/web/api.js";
import { browserStorage } from "../../src/web/browser.js";
import {
  EMPTY_FLOW,
  declineArray,
  forceField,
  resolvePrompt,
  settleAsked,
  type Flow,
} from "../../src/web/flow.js";
import type { FramedQuestion } from "../../src/web/questions.js";
import { answeredRows, progressOf } from "../../src/web/rows.js";
import { abuelaSchema } from "../../src/web/schema.js";
import { STRINGS, type Strings } from "../../src/web/strings.js";
import { clearSession, loadSession, saveSession } from "../../src/web/storage.js";
import { BowlMark } from "./Icons";
import { Interview } from "./Interview";
import { LanguagePick } from "./LanguagePick";
import { Review } from "./Review";

interface Notice {
  tone: "error" | "info";
  text: string;
}

function errorText(code: ApiErrorCode, t: Strings): string {
  switch (code) {
    case "missing-credentials":
      return t.errorProviderNotConfigured;
    case "bad-request":
      return t.errorBadRequest;
    case "invalid-session":
    case "schema-mismatch":
      return t.errorSession;
    case "model-unavailable":
      return t.errorModel;
    case "rate-limited":
      return t.errorRateLimited;
    case "too-many-turns":
      return t.errorTooManyTurns;
    case "network":
      return t.errorNetwork;
    default:
      return t.errorTryAgain;
  }
}

/**
 * The whole app on one page: language pick, interview, review. The skeleton decides what happens
 * to the session; this component only calls its transitions, saves the result in the browser,
 * and draws it. The session also lives in memory, so if the browser cannot save it the page keeps
 * working and both exports stay available.
 */
export function App() {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [flow, setFlow] = useState<Flow>(EMPTY_FLOW);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [storageFailed, setStorageFailed] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const lang: Lang = languageOf(session?.language);
  const t = STRINGS[lang];

  // Resume a saved interview. A session saved under another schema id is discarded by loadSession.
  useEffect(() => {
    const loaded = loadSession(browserStorage(), abuelaSchema);
    if (loaded.status === "restored") {
      setSession(checkRecord(loaded.session, abuelaSchema));
      setFlow(loaded.flow);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (session) document.documentElement.lang = lang;
  }, [session, lang]);

  const prompt = useMemo(() => (session ? resolvePrompt(session, abuelaSchema, flow) : null), [session, flow]);
  const rows = useMemo(() => (session ? answeredRows(session, abuelaSchema) : []), [session]);
  const progress = useMemo(() => (session ? progressOf(session, abuelaSchema) : { done: 0, total: 0 }), [session]);

  // New questions start at the top of the page, not where the reply box was.
  const promptKey =
    prompt === null ? "" : "questions" in prompt ? prompt.questions.map((q) => q.path).join("|") : prompt.kind;
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [promptKey]);

  /**
   * Run the record check, keep the result in memory, and save it in the browser after every
   * change. A refused save shows a message and changes nothing else.
   */
  const commit = useCallback((next: Session, nextFlow: Flow) => {
    const checked = checkRecord(next, abuelaSchema);
    setSession(checked);
    setFlow(nextFlow);
    setStorageFailed(!saveSession(browserStorage(), checked, nextFlow));
  }, []);

  /** Apply one change to the current session. If it throws, the session stays as it was. */
  function act(change: (current: Session) => { session: Session; flow?: Flow }) {
    if (!session || busy) return;
    setNotice(null);
    try {
      const result = change(session);
      commit(result.session, result.flow ?? flow);
    } catch {
      setNotice({ tone: "error", text: labelsFor(lang).errorAnswerNotSaved });
    }
  }

  function pickLanguage(chosen: Lang) {
    commit(createSession(abuelaSchema, { language: chosen }), EMPTY_FLOW);
  }

  function switchLanguage(chosen: Lang) {
    // Stored values do not depend on the language, so only the session language changes.
    act((current) => ({ session: { ...current, language: chosen } }));
  }

  async function send(reply: string, questions: FramedQuestion[]): Promise<boolean> {
    if (!session || busy) return false;
    setBusy(true);
    setNotice(null);
    const asked = questions.map((q) => q.path);
    try {
      const started = beginTurn(session, asked);
      const result = await postTurn((input, init) => fetch(input, init), { session: serialize(started), reply });
      if (!result.ok) {
        setNotice({ tone: "error", text: errorText(result.code, t) });
        return false;
      }
      const next = resume(result.response.session, abuelaSchema);
      if (result.response.couldNotRead) {
        commit(next, flow);
        setNotice({ tone: "error", text: t.couldNotRead });
        return false;
      }
      commit(next, settleAsked(flow, asked));
      if (!result.response.understood) setNotice({ tone: "info", text: t.nothingFound });
      return true;
    } catch {
      setNotice({ tone: "error", text: t.errorTryAgain });
      return false;
    } finally {
      setBusy(false);
    }
  }

  function startOver() {
    clearSession(browserStorage());
    setSession(null);
    setFlow(EMPTY_FLOW);
    setNotice(null);
    setStorageFailed(false);
    setConfirmingReset(false);
  }

  /** Apply `change` to each path, in order, as one step. */
  function each(paths: readonly FieldPath[], change: (current: Session, path: FieldPath) => Session) {
    act((s) => ({ session: paths.reduce((acc, path) => change(acc, path), s) }));
  }

  let content: ReactNode;
  if (!ready) {
    content = (
      <p className="muted" aria-busy="true">
        {t.loading}
      </p>
    );
  } else if (!session || !prompt) {
    content = <LanguagePick onPick={pickLanguage} />;
  } else if (prompt.kind === "ask" || prompt.kind === "optional") {
    content = (
      <Interview
        session={session}
        prompt={prompt}
        progress={progress}
        rows={rows}
        lang={lang}
        t={t}
        busy={busy}
        onSend={send}
        onSkip={(paths) =>
          act((s) => ({ session: paths.reduce((acc, path) => skip(acc, path), s), flow: settleAsked(flow, paths) }))
        }
        onConfirm={(paths) => each(paths, confirmField)}
        onResolve={(path, choice) => act((s) => ({ session: resolveConflict(s, path, choice) }))}
        onNothingToAdd={(questions) =>
          act((s) => ({ session: s, flow: settleAsked(flow, questions.map((q) => q.path)) }))
        }
        onChange={(path) => act((s) => ({ session: reopen(s, path), flow: forceField(flow, path) }))}
      />
    );
  } else if (prompt.kind === "another") {
    content = (
      <section className="card another" aria-labelledby="another-title">
        <h2 className="section-title" id="another-title">
          {t.anotherTitle}
        </h2>
        <div className="actions">
          <button
            type="button"
            className="button primary"
            onClick={() => act((s) => ({ session: addItem(s, abuelaSchema, prompt.arrayPath) }))}
          >
            {t.anotherYes}
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={() => act((s) => ({ session: s, flow: declineArray(flow, prompt.key) }))}
          >
            {t.anotherNo}
          </button>
        </div>
      </section>
    );
  } else if (prompt.kind === "review") {
    content = (
      <Review
        session={session}
        summary={prompt.summary}
        lang={lang}
        t={t}
        onChange={(path) => act((s) => ({ session: reopen(s, path), flow: forceField(flow, path) }))}
        onApprove={() => act((s) => ({ session: approveSession(s, abuelaSchema) }))}
      />
    );
  } else {
    content = (
      <p className="banner error" role="alert">
        {t.errorTryAgain}
      </p>
    );
  }

  return (
    <div className="shell">
      <header className="top">
        <div className="top-inner">
          <span className="brand">
            <BowlMark />
            <span>{t.appName}</span>
          </span>
          {session ? (
            <div className="segmented" role="group" aria-label={t.language}>
              {(["en", "es"] as const).map((option) => (
                <button
                  type="button"
                  key={option}
                  aria-pressed={option === lang}
                  aria-label={option === "en" ? "English" : "Español"}
                  lang={option}
                  onClick={() => switchLanguage(option)}
                >
                  {option.toUpperCase()}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </header>

      <main className="main" id="main">
        {storageFailed ? (
          <p className="banner error" role="alert">
            {t.errorStorage}
          </p>
        ) : null}
        {notice ? (
          <p className={`banner ${notice.tone}`} role={notice.tone === "error" ? "alert" : "status"}>
            {notice.text}
          </p>
        ) : null}
        {content}
      </main>

      {session ? (
        <footer className="foot">
          <p className="small muted">{t.privacyNote}</p>
          {confirmingReset ? (
            <div className="actions">
              <button type="button" className="button danger" onClick={startOver}>
                {t.startOverConfirm}
              </button>
              <button type="button" className="button quiet" onClick={() => setConfirmingReset(false)}>
                {t.startOverCancel}
              </button>
            </div>
          ) : (
            <button type="button" className="link-button" onClick={() => setConfirmingReset(true)}>
              {t.startOver}
            </button>
          )}
        </footer>
      ) : null}
    </div>
  );
}
