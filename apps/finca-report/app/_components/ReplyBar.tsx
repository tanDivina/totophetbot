"use client";

import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import type { Lang } from "../../src/labels.js";
import type { Strings } from "../../src/web/strings.js";
import {
  EMPTY_DRAFT,
  VOICE_REVIEW_HINT,
  canSend,
  draftEdited,
  draftHeard,
  draftSend,
  draftStart,
  draftStopped,
  voiceNotice,
  type Draft,
} from "../../src/voice/index.js";
import { MAX_REPLY_CHARS } from "../../src/web/limits.js";
import { MicIcon, StopIcon } from "./Icons";
import { useVoice } from "./useVoice";

interface Props {
  lang: Lang;
  t: Strings;
  busy: boolean;
  /** Resolves true when the reply was accepted, so the box can clear. */
  onSend: (text: string) => Promise<boolean>;
}

/**
 * The answer box, fixed to the bottom of the screen so it stays under the thumb. A large
 * microphone button fills the box with what the browser hears. The person reads the text, fixes
 * it, and taps Send: nothing leaves the box before that (R1.4). The box works with or without
 * voice (R1.5).
 */
export function ReplyBar({ lang, t, busy, onSend }: Props) {
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  /** The box holds words that came from the microphone, so the review hint is shown. */
  const [heard, setHeard] = useState(false);

  const voice = useVoice(lang, {
    onInterim: (text) => {
      setHeard(true);
      setDraft((current) => draftHeard(current, text));
    },
    onFinal: (text) => {
      setHeard(true);
      setDraft((current) => draftHeard(current, text));
    },
  });

  // When listening ends, the text stays in the box and voice may no longer write into it.
  useEffect(() => {
    if (!voice.listening) setDraft((current) => draftStopped(current));
  }, [voice.listening]);

  function toggleMicrophone() {
    if (voice.listening) {
      voice.stop();
      return;
    }
    setDraft((current) => draftStart(current));
    voice.start();
  }

  async function submit() {
    const outgoing = draftSend(draft);
    if (outgoing === undefined || busy) return;
    voice.stop();
    if (await onSend(outgoing.text)) {
      setDraft(outgoing.next);
      setHeard(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void submit();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void submit();
    }
  }

  // One line of status, in this order: why voice is off, that it is listening, what to do next.
  let status = "";
  if (voice.error !== undefined) status = voiceNotice(voice.error, lang);
  else if (voice.listening) status = t.micListening;
  else if (heard && canSend(draft)) status = VOICE_REVIEW_HINT[lang];

  const micDisabled = busy || !voice.available;
  const micLabel = voice.listening ? t.micStop : t.micStart;

  return (
    <form className="reply-bar" onSubmit={onSubmit}>
      <div className="reply-inner">
        <p className="voice-status" id="voice-status" role="status">
          {status}
          {voice.listening && voice.tag !== undefined ? (
            <span className="voice-tag"> {t.voiceTag(voice.tag)}</span>
          ) : null}
        </p>
        <label className="reply-label visually-hidden" htmlFor="reply">
          {t.replyLabel}
        </label>
        <textarea
          id="reply"
          className="reply-input"
          rows={2}
          maxLength={MAX_REPLY_CHARS}
          value={draft.text}
          readOnly={busy}
          onChange={(event) => {
            // A typed correction wins over speech that is still arriving.
            const typed = event.target.value;
            voice.stop();
            setDraft((current) => draftEdited(current, typed));
          }}
          onKeyDown={onKeyDown}
          autoComplete="off"
          enterKeyHint="send"
        />
        <div className="reply-actions">
          <button
            type="button"
            className={`mic${voice.listening ? " listening" : ""}`}
            aria-describedby="voice-status voice-privacy"
            disabled={micDisabled}
            onClick={toggleMicrophone}
          >
            {voice.listening ? <StopIcon /> : <MicIcon />}
            <span className="mic-label">{micLabel}</span>
          </button>
          <button
            type="submit"
            className="button primary send"
            disabled={busy || !canSend(draft)}
            aria-busy={busy}
          >
            {busy ? t.sending : t.send}
          </button>
        </div>
      </div>
    </form>
  );
}
