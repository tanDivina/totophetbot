import type { LoadedSchema, Session } from "@totophetbot/skeleton";
import { LABELS, isIsoDate, languageOf, type Lang } from "../labels.js";
import { approvedRecord } from "./guard.js";
import { jsonForRecord } from "./json.js";
import { markdownForReport } from "./markdown.js";
import { readReport } from "./report.js";
import { whatsAppForReport } from "./whatsapp.js";

export type ExportFormat = "json" | "markdown" | "whatsapp";

const EXTENSION: Record<ExportFormat, string> = { json: "json", markdown: "md", whatsapp: "txt" };
const MIME_TYPE: Record<ExportFormat, string> = {
  json: "application/json",
  markdown: "text/markdown",
  whatsapp: "text/plain",
};

/**
 * "informe-finca-2026-03-14.md" or "field-report-2026-03-14.json". The date is part of the name,
 * so reports of different days never overwrite each other. Only a real `YYYY-MM-DD` date is used,
 * so a stored value can never put other characters into a file name. With no date the name has
 * none either.
 */
export function reportFileName(reportDate: string | undefined, format: ExportFormat, lang: Lang): string {
  const date = reportDate !== undefined && isIsoDate(reportDate) ? `-${reportDate}` : "";
  return `${LABELS[lang].fileBase}${date}.${EXTENSION[format]}`;
}

export interface ExportFile {
  format: ExportFormat;
  fileName: string;
  mimeType: string;
  content: string;
}

/**
 * All three exports of an approved session, each with its file name. The guard runs once, so the
 * three files come from the same approved record. Throws `ExportError` and returns nothing when
 * the session is not approved or changed after approval.
 */
export function exportFiles(
  session: Session,
  schema: LoadedSchema,
  lang: Lang = languageOf(session.language),
): Record<ExportFormat, ExportFile> {
  const record = approvedRecord(session, schema);
  const data = readReport(record);
  const file = (format: ExportFormat, content: string): ExportFile => ({
    format,
    fileName: reportFileName(data.reportDate, format, lang),
    mimeType: MIME_TYPE[format],
    content,
  });
  return {
    json: file("json", jsonForRecord(record)),
    markdown: file("markdown", markdownForReport(data, lang)),
    whatsapp: file("whatsapp", whatsAppForReport(data, lang)),
  };
}
