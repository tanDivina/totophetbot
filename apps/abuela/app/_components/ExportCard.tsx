"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { copyText, downloadText } from "../../src/web/browser.js";
import type { ExportFile } from "../../src/web/exports.js";
import type { Strings } from "../../src/web/strings.js";
import { CheckIcon, CopyIcon, DownloadIcon } from "./Icons";

interface Props {
  title: string;
  note: string;
  file: ExportFile;
  t: Strings;
  /** Shown above the buttons, for example the card drawn as readable text. */
  children?: ReactNode;
}

/** One export: what it is, Copy and Download buttons, and the raw text under "Show text". */
export function ExportCard({ title, note, file, t, children }: Props) {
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
      {children}
      <div className="actions">
        <button type="button" className="button secondary" onClick={() => void copy()}>
          {state === "copied" ? <CheckIcon /> : <CopyIcon />}
          {state === "copied" ? t.copied : t.copy}
        </button>
        <button
          type="button"
          className="button secondary"
          onClick={() => downloadText(file.fileName, file.mime, file.content)}
        >
          <DownloadIcon />
          {t.download}
        </button>
      </div>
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
