"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  approveSession,
  beginTurn,
  checkRecord,
  confirm as confirmField,
  reopen,
  resolveConflict,
  resume,
  serialize,
  skip,
  type Session,
} from "@totophetbot/skeleton";
import { buildChecklist, fieldsToAsk } from "../../src/checklist/index.js";
import { postDraft, postExtract } from "../../src/web/api.js";
import { COPY, apiErrorText } from "../../src/web/copy.js";
import type { FramedQuestion } from "../../src/web/questions.js";
import { EMPTY_FLOW, forceField, resolvePrompt, settleAsked, type Flow } from "../../src/web/flow.js";
import { readSources, type ReadSourcesInput } from "../../src/web/read-sources.js";
import { answeredRows, progressOf } from "../../src/web/rows.js";
import { schemaForRepo } from "../../src/web/schema.js";
import { EMPTY_SOURCES, currentDraft, type DraftState, type SourcesState } from "../../src/web/sources.js";
import { clearState, loadState, saveState } from "../../src/web/storage.js";
import { BoneMark } from "./Icons";
import { Interview } from "./Interview";
import { Review } from "./Review";
import { Sources } from "./Sources";
import { Steps, type Screen } from "./Steps";

interface Notice {
  tone: "error" | "info";
  text: string;
}

/** Everything the app remembers. Saved to localStorage after every change. */
interface AppState {
  session: Session | null;
  flow: Flow;
  sources: SourcesState;
  draft: DraftState | null;
}

const EMPTY_STATE: AppState = { session: null, flow: EMPTY_FLOW, sources: EMPTY_SOURCES, draft: null };

/**
 * The last state saved in this tab. It matters only when the browser blocks localStorage: the
 * three screens are three pages, and this keeps the state across a page change in that case.
 */
let memoryState: AppState | null = null;

const fetchFn = (input: string, init: { method: "POST"; headers: Record<string, string>; body: string }) =>
  fetch(input, init);

/**
 * The whole app behind three routes: sources, interview, review. Each page renders this with its
 * own screen. The state lives in localStorage, so a page change or a reload picks up where the
 * person was. The skeleton decides what happens to the session; this component only calls its
 * transitions, saves the result, and draws it.
 */
export function App({ screen }: { screen: Screen }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<AppState>(EMPTY_STATE);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [discarded, setDiscarded] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const { session, flow, sources } = state;
  const repoUrl = sources.facts?.ref.url;
  const schema = useMemo(() => schemaForRepo(repoUrl), [repoUrl]);
  const draft = useMemo(() => currentDraft(session, state.draft), [session, state.draft]);

  // Resume a saved interview. A session saved under another schema id is discarded by loadState.
  useEffect(() => {
    const loaded = loadState(window.localStorage);
    if (loaded.status === "restored") {
      setState({ ...loaded.saved, session: checkRecord(loaded.saved.session, loaded.schema) });
    } else if (loaded.status === "discarded") {
      setDiscarded(true);
    } else if (memoryState !== null) {
      setState(memoryState);
    }
    setReady(true);
  }, []);

  const checklist = useMemo(
    () => (session ? buildChecklist(sources.requirements, session, sources.facts, schema) : []),
    [session, sources.requirements, sources.facts, schema],
  );
  const prompt = useMemo(
    () => (session ? resolvePrompt(session, schema, flow, fieldsToAsk(checklist, session)) : null),
    [session, schema, flow, checklist],
  );
  const rows = useMemo(() => (session ? answeredRows(session, schema) : []), [session, schema]);
  const progress = useMemo(() => (session ? progressOf(session, schema) : { done: 0, total: 0 }), [session, schema]);

  // Send the person to the screen that fits the state. The interview ends at the review, and a
  // change made on the review (or a reset) sends them back to the questions.
  useEffect(() => {
    if (!ready) return;
    if (screen !== "sources" && session === null) router.replace("/");
    else if (screen === "interview" && prompt?.kind === "review") router.replace("/review");
    else if (screen === "review" && prompt !== null && prompt.kind !== "review") router.replace("/interview");
  }, [ready, screen, session, prompt, router]);

  // New questions start at the top of the page, not where the reply box was.
  const promptKey = prompt === null ? "" : "questions" in prompt ? prompt.questions.map((q) => q.path).join("|") : prompt.kind;
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [promptKey, screen]);

  /** Keep the state and save it. Saving can fail (private mode, quota); then the person is told. */
  function save(next: AppState) {
    setState(next);
    memoryState = next;
    if (next.session === null) return;
    const saved = saveState(window.localStorage, {
      session: next.session,
      flow: next.flow,
      sources: next.sources,
      draft: next.draft,
    });
    if (!saved) setNotice({ tone: "info", text: COPY.storageBlocked });
  }

  /** Run the record check, keep the result, and save it after every change. */
  function commit(next: Session, nextFlow: Flow) {
    save({ ...state, session: checkRecord(next, schema), flow: nextFlow });
  }

  /** Apply one skeleton transition to the current session. */
  function act(change: (current: Session) => { session: Session; flow?: Flow }) {
    if (!session || busy) return;
    setNotice(null);
    try {
      const result = change(session);
      commit(result.session, result.flow ?? flow);
    } catch {
      setNotice({ tone: "error", text: COPY.errorTryAgain });
    }
  }

  const withRepo = <T extends object>(body: T): T | (T & { repoUrl: string }) =>
    repoUrl === undefined ? body : { ...body, repoUrl };

  async function readSourcesNow(input: ReadSourcesInput) {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const out = await readSources(fetchFn, input);
      save({ session: out.session, flow: out.flow, sources: out.sources, draft: null });
      // With nothing to report there is nothing to read first: go straight to the questions.
      if (out.sources.messages.length === 0) router.push("/interview");
    } catch {
      setNotice({ tone: "error", text: COPY.errorTryAgain });
    } finally {
      setBusy(false);
    }
  }

  async function send(reply: string, questions: FramedQuestion[]): Promise<boolean> {
    if (!session || busy) return false;
    setBusy(true);
    setNotice(null);
    const asked = questions.map((q) => q.path);
    try {
      const started = beginTurn(session, asked);
      const result = await postExtract(fetchFn, withRepo({ session: serialize(started), reply }));
      if (!result.ok) {
        setNotice({ tone: "error", text: apiErrorText(result.code) });
        return false;
      }
      const next = resume(result.value.session, schema);
      if (result.value.couldNotRead) {
        commit(next, flow);
        setNotice({ tone: "error", text: COPY.couldNotRead });
        return false;
      }
      commit(next, settleAsked(flow, asked));
      if (!result.value.understood) setNotice({ tone: "info", text: COPY.nothingFound });
      return true;
    } catch {
      setNotice({ tone: "error", text: COPY.errorTryAgain });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function writeDraft() {
    if (!session || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await postDraft(fetchFn, withRepo({ session: serialize(session) }));
      if (!result.ok) {
        setNotice({ tone: "error", text: apiErrorText(result.code) });
        return;
      }
      save({
        ...state,
        draft: { text: result.value.text, recordHash: result.value.recordHash, acknowledged: [], edited: false },
      });
    } catch {
      setNotice({ tone: "error", text: COPY.errorTryAgain });
    } finally {
      setBusy(false);
    }
  }

  function saveDraftText(text: string) {
    if (draft === null) return;
    // The claim check runs again on the new text when the screen redraws. Kept flags stay kept
    // while their token is still in the text.
    save({ ...state, draft: { ...draft, text, edited: true } });
  }

  function toggleKeep(key: string) {
    if (draft === null) return;
    const kept = draft.acknowledged.includes(key);
    save({
      ...state,
      draft: { ...draft, acknowledged: kept ? draft.acknowledged.filter((k) => k !== key) : [...draft.acknowledged, key] },
    });
  }

  function startOver() {
    clearState(window.localStorage);
    memoryState = null;
    setState(EMPTY_STATE);
    setNotice(null);
    setDiscarded(false);
    setConfirmingReset(false);
    if (screen !== "sources") router.replace("/");
  }

  const changeField = (path: string) => act((s) => ({ session: reopen(s, path), flow: forceField(flow, path) }));

  let content: ReactNode;
  if (!ready) {
    content = (
      <p className="muted" aria-busy="true">
        {COPY.loading}
      </p>
    );
  } else if (screen === "sources") {
    content = (
      <Sources
        sources={sources}
        hasSession={session !== null}
        busy={busy}
        onRead={(input) => void readSourcesNow(input)}
        onContinue={() => router.push("/interview")}
      />
    );
  } else if (!session || !prompt) {
    content = (
      <p className="muted" aria-busy="true">
        {COPY.loading}
      </p>
    );
  } else if (screen === "interview" && (prompt.kind === "ask" || prompt.kind === "optional")) {
    content = (
      <Interview
        session={session}
        schema={schema}
        prompt={prompt}
        progress={progress}
        rows={rows}
        busy={busy}
        onSend={send}
        onSkip={(path) => act((s) => ({ session: skip(s, path), flow: settleAsked(flow, [path]) }))}
        onConfirm={(path) => act((s) => ({ session: confirmField(s, path) }))}
        onResolve={(path, choice) => act((s) => ({ session: resolveConflict(s, path, choice) }))}
        onNothingToAdd={(questions) =>
          act((s) => ({ session: s, flow: settleAsked(flow, questions.map((q) => q.path)) }))
        }
        onChange={changeField}
      />
    );
  } else if (screen === "review" && prompt.kind === "review") {
    content = (
      <Review
        session={session}
        schema={schema}
        summary={prompt.summary}
        checklist={checklist}
        checklistState={sources.checklist}
        draft={draft}
        busy={busy}
        onChange={changeField}
        onApprove={() => act((s) => ({ session: approveSession(s, schema) }))}
        onWriteDraft={() => void writeDraft()}
        onSaveDraftText={saveDraftText}
        onToggleKeep={toggleKeep}
      />
    );
  } else if (prompt.kind === "blocked") {
    content = (
      <p className="banner error" role="alert">
        {COPY.errorTryAgain}
      </p>
    );
  } else {
    // The effect above is sending the person to the right screen.
    content = (
      <p className="muted" aria-busy="true">
        {COPY.loading}
      </p>
    );
  }

  return (
    <div className="shell">
      <header className="top">
        <div className="top-inner">
          <span className="brand">
            <BoneMark />
            <span>{COPY.appName}</span>
          </span>
        </div>
        <div className="top-inner">
          <Steps screen={screen} hasSession={session !== null} canReview={prompt?.kind === "review"} />
        </div>
      </header>

      <main className="main" id="main">
        {discarded ? (
          <p className="banner info" role="status">
            {COPY.discardedNote}
          </p>
        ) : null}
        {notice ? (
          <p className={`banner ${notice.tone}`} role={notice.tone === "error" ? "alert" : "status"}>
            {notice.text}
          </p>
        ) : null}
        {content}
      </main>

      {ready && session ? (
        <footer className="foot">
          <p className="small muted">{COPY.privacyNote}</p>
          {confirmingReset ? (
            <div className="actions">
              <button type="button" className="button danger" onClick={startOver}>
                {COPY.startOverConfirm}
              </button>
              <button type="button" className="button quiet" onClick={() => setConfirmingReset(false)}>
                {COPY.startOverCancel}
              </button>
            </div>
          ) : (
            <button type="button" className="link-button" onClick={() => setConfirmingReset(true)}>
              {COPY.startOver}
            </button>
          )}
        </footer>
      ) : null}
    </div>
  );
}
