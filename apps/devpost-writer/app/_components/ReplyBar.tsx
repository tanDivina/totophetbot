"use client";

import { useState, type FormEvent, type KeyboardEvent } from "react";
import { MAX_REPLY_CHARS } from "../../src/web/api.js";
import { COPY } from "../../src/web/copy.js";

interface Props {
  busy: boolean;
  /** Resolves true when the reply was accepted, so the box can clear. */
  onSend: (text: string) => Promise<boolean>;
}

/** The free-text reply box, fixed to the bottom of the screen so it stays under the thumb. */
export function ReplyBar({ busy, onSend }: Props) {
  const [text, setText] = useState("");

  async function submit() {
    const value = text.trim();
    if (value === "" || busy) return;
    if (await onSend(value)) setText("");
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

  return (
    <form className="reply-bar" onSubmit={onSubmit}>
      <div className="reply-inner">
        <label className="reply-label" htmlFor="reply">
          {COPY.replyLabel}
        </label>
        <div className="reply-row">
          <textarea
            id="reply"
            className="reply-input"
            rows={3}
            value={text}
            readOnly={busy}
            maxLength={MAX_REPLY_CHARS}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKeyDown}
            autoComplete="off"
            enterKeyHint="send"
          />
          <button type="submit" className="button primary" disabled={busy || text.trim() === ""} aria-busy={busy}>
            {busy ? COPY.sending : COPY.send}
          </button>
        </div>
      </div>
    </form>
  );
}
