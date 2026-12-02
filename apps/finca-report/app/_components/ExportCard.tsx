"use client";

import { useEffect, useRef, useState } from "react";
import type { ExportFile } from "../../src/export/index.js";
import { copyText, downloadText } from "../../src/web/browser.js";
import type { Strings } from "../../src/web/strings.js";
import { CheckIcon, CopyIcon, DownloadIcon } from "./Icons";

interface Props {
  title: string;
  note: string;
  file: ExportFile;
  t: Strings;
  /** Make Copy the main button. Used for the WhatsApp text, which people paste into a chat. */
  primaryCopy?: boolean;
}

/** One export: what it is, a preview of the text, and Copy and Download buttons. */
export function ExportCard({ title, note, file, t, primaryCopy = false }: Props) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    const ok = await copyText(file.content);
    setState(ok ? "copied" : "failed");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), 2500);
  }

  return (
    <article className="card export">
      <h3 className="export-title">{title}</h3>
      <p className="small muted">{note}</p>
      <div className="actions">
        <button type="button" className={`button ${primaryCopy ? "primary" : "secondary"}`} onClick={() => void copy()}>
          {state === "copied" ? <CheckIcon /> : <CopyIcon />}
          {state === "copied" ? t.copied : t.copy}
        </button>
        <button
          type="button"
          className="button secondary"
          onClick={() => downloadText(file.fileName, file.mimeType, file.content)}
        >
          <DownloadIcon />
          {t.download}
        </button>
      </div>
      <p className="small muted file-name">{file.fileName}</p>
      <p className={`small copy-status${state === "copied" ? " visually-hidden" : ""}`} role="status">
        {state === "failed" ? t.copyFailed : state === "copied" ? t.copied : ""}
      </p>
      <details className="disclosure">
        <summary>{t.preview}</summary>
        <pre className="preview" tabIndex={0}>
          {file.content}
        </pre>
      </details>
    </article>
  );
}
