"use client";

import { useEffect, useRef, useState } from "react";
import { copyText, downloadText } from "../../src/web/browser";
import { COPY } from "../../src/web/copy.js";
import type { ExportFile } from "../../src/web/exports.js";
import { CheckIcon, CopyIcon, DownloadIcon } from "./Icons";

interface Props {
  title: string;
  note: string;
  file: ExportFile;
}

/** One export: what it is, a preview of the text, and Copy and Download buttons. */
export function ExportCard({ title, note, file }: Props) {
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
        <button type="button" className="button secondary" onClick={() => void copy()}>
          {state === "copied" ? <CheckIcon /> : <CopyIcon />}
          {state === "copied" ? COPY.copied : COPY.copy}
        </button>
        <button
          type="button"
          className="button secondary"
          onClick={() => downloadText(file.fileName, file.mime, file.content)}
        >
          <DownloadIcon />
          {COPY.download}
        </button>
      </div>
      <p className={`small copy-status${state === "copied" ? " visually-hidden" : ""}`} role="status">
        {state === "failed" ? COPY.copyFailed : state === "copied" ? COPY.copied : ""}
      </p>
      <details className="disclosure">
        <summary>{COPY.preview}</summary>
        <pre className="preview" tabIndex={0}>
          {file.content}
        </pre>
      </details>
    </article>
  );
}
