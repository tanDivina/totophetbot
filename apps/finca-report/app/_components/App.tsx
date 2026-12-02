"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  addItem,
  approveSession,
  beginTurn,
  checkRecord,
  confirm as confirmField,
  createSession,
  propose,
  reopen,
  resolveConflict,
  resume,
  serialize,
  skip,
  type Session,
} from "@totophetbot/skeleton";
import { isIsoDate, languageOf, type Lang } from "../../src/labels.js";
import type { FramedQuestion } from "../../src/prompts/index.js";
import { postTurn, type ApiErrorCode } from "../../src/web/api.js";
import { isReportableDate, localIsoDate } from "../../src/web/dates.js";
import {
  EMPTY_FLOW,
  declineArray,
  forceField,
  resolvePrompt,
  settleAsked,
  type Flow,
} from "../../src/web/flow.js";
import { answeredRows, progressOf } from "../../src/web/rows.js";
import { fincaSchema } from "../../src/web/schema.js";
import { STRINGS, type Strings } from "../../src/web/strings.js";
import { clearSession, loadSession, saveSession } from "../../src/web/storage.js";
import { LeafMark } from "./Icons";
import { Interview } from "./Interview";
import { Review } from "./Review";
import { StartScreen } from "./StartScreen";

interface Notice {
  tone: "error" | "info";
  text: string;
}

function errorText(code: ApiErrorCode, t: Strings): string {
  switch (code) {
    case "missing-credentials":
      return t.errorMissingCredentials;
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
 * The whole app on one page: start, interview, review. The skeleton decides what happens to the
 * session; this component only calls its transitions, saves the result in the browser, and draws it.
 */
export function App() {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [flow, setFlow] = useState<Flow>(EMPTY_FLOW);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const lang: Lang = languageOf(session?.language);
  const t = STRINGS[lang];

  // Resume a saved report. A session saved under another schema id is discarded by loadSession.
  useEffect(() => {
    const loaded = loadSession(window.localStorage, fincaSchema);
    if (loaded.status === "restored") {
      setSession(checkRecord(loaded.session, fincaSchema));
      setFlow(loaded.flow);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    document.documentElement.lang = session ? lang : "es";
  }, [session, lang]);

  const prompt = useMemo(() => (session ? resolvePrompt(session, fincaSchema, flow) : null), [session, flow]);
  const rows = useMemo(() => (session ? answeredRows(session, fincaSchema) : []), [session]);
  const progress = useMemo(() => (session ? progressOf(session, fincaSchema) : { done: 0, total: 0 }), [session]);

  // New questions start at the top of the page, not where the answer box was.
  const promptKey =
    prompt === null ? "" : "questions" in prompt ? prompt.questions.map((q) => q.path).join("|") : prompt.kind;
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [promptKey]);

  /** Run the record check, keep the result, and save it after every change. */
  const commit = useCallback((next: Session, nextFlow: Flow) => {
    const checked = checkRecord(next, fincaSchema);
    setSession(checked);
    setFlow(nextFlow);
    saveSession(window.localStorage, checked, nextFlow);
  }, []);

  /** Apply one skeleton transition to the current session. */
  function act(change: (current: Session) => { session: Session; flow?: Flow }) {
    if (!session || busy) return;
    setNotice(null);
    try {
      const result = change(session);
      commit(result.session, result.flow ?? flow);
    } catch {
      setNotice({ tone: "error", text: t.errorTryAgain });
    }
  }

  /**
   * Begin a report. The day chosen on the start screen becomes a proposal for the report date,
   * with that screen as its source, and the first question asks the person to confirm it. It is
   * never stored as confirmed without the person's yes.
   */
  function start(chosen: Lang, date: string) {
    let created = createSession(fincaSchema, {
      language: chosen,
      documents: [{ name: STRINGS[chosen].dateSource, text: date }],
    });
    if (isReportableDate(date, localIsoDate(new Date()))) {
      created = propose(created, "/reportDate", date, { kind: "document", turn: 0, quote: date }, "needs-confirmation");
    }
    commit(created, EMPTY_FLOW);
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
      // Only the text the person reviewed and the device date leave the browser. The date lets the
      // model read "hoy" and "ayer".
      const today = localIsoDate(new Date());
      const result = await postTurn((input, init) => fetch(input, init), {
        session: serialize(started),
        reply,
        ...(isIsoDate(today) ? { today } : {}),
      });
      if (!result.ok) {
        setNotice({ tone: "error", text: errorText(result.code, t) });
        return false;
      }
      const next = resume(result.response.session, fincaSchema);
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
    clearSession(window.localStorage);
    setSession(null);
    setFlow(EMPTY_FLOW);
    setNotice(null);
    setConfirmingReset(false);
  }

  let content: ReactNode;
  if (!ready) {
    content = (
      <p className="muted" aria-busy="true">
        {t.loading}
      </p>
    );
  } else if (!session || !prompt) {
    content = <StartScreen onStart={start} />;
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
        onSkip={(path) => act((s) => ({ session: skip(s, path), flow: settleAsked(flow, [path]) }))}
        onConfirm={(path) => act((s) => ({ session: confirmField(s, path) }))}
        onResolve={(path, choice) => act((s) => ({ session: resolveConflict(s, path, choice) }))}
        onNothingToAdd={(group) => act((s) => ({ session: s, flow: settleAsked(flow, group) }))}
        onChange={(path) => act((s) => ({ session: reopen(s, path), flow: forceField(flow, path) }))}
      />
    );
  } else if (prompt.kind === "another") {
    const text = t.another(prompt.topic, prompt.plotName);
    content = (
      <section className="card another" aria-labelledby="another-title">
        <h2 className="section-title" id="another-title">
          {text.title}
        </h2>
        <div className="actions">
          <button
            type="button"
            className="button primary"
            onClick={() => act((s) => ({ session: addItem(s, fincaSchema, prompt.arrayPath) }))}
          >
            {text.yes}
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={() => act((s) => ({ session: s, flow: declineArray(flow, prompt.key) }))}
          >
            {text.no}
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
        onApprove={() => act((s) => ({ session: approveSession(s, fincaSchema) }))}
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
            <LeafMark />
            <span>{t.appName}</span>
          </span>
          {session ? (
            <div className="segmented" role="group" aria-label={t.language}>
              {(["es", "en"] as const).map((option) => (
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
