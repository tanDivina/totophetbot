import type { LoadedSchema, Session } from "@totophetbot/skeleton";
import {
  ExportError,
  exportJson,
  exportJsonLd,
  exportMarkdown,
  exportWhatsApp,
  type ExportErrorCode,
} from "../export/index.js";
import type { Lang } from "../labels.js";

// Everything the review screen can copy or download, built by the app's export templates from
// the approved record. Each template goes through the skeleton export guard, so a session that
// is not approved, or changed after approval, produces no text at all (R4.3).

export type ExportKind = "json" | "markdown" | "json-ld" | "whatsapp";

export interface ExportFile {
  kind: ExportKind;
  fileName: string;
  mime: string;
  content: string;
  /** Index in the record's `tours` array. Only for the WhatsApp texts. */
  tourIndex?: number;
  /** The tour's name or a numbered fallback. Only for the WhatsApp texts. */
  tourLabel?: string;
}

export type ExportBundle =
  | { ok: true; json: ExportFile; markdown: ExportFile; jsonLd: ExportFile; whatsapp: ExportFile[] }
  | { ok: false; code: ExportErrorCode };

export const FILE_BASE = "tour-listing";

/** Build every export. Returns the guard's refusal code instead of throwing it. */
export function buildExports(session: Session, schema: LoadedSchema, lang: Lang): ExportBundle {
  try {
    const whatsapp = exportWhatsApp(session, schema, lang).map(
      (item): ExportFile => ({
        kind: "whatsapp",
        fileName: `${FILE_BASE}-whatsapp-tour-${item.index + 1}.txt`,
        mime: "text/plain",
        content: item.text,
        tourIndex: item.index,
        tourLabel: item.tour,
      }),
    );
    return {
      ok: true,
      json: { kind: "json", fileName: `${FILE_BASE}.json`, mime: "application/json", content: exportJson(session, schema) },
      markdown: {
        kind: "markdown",
        fileName: `${FILE_BASE}.md`,
        mime: "text/markdown",
        content: exportMarkdown(session, schema, lang),
      },
      jsonLd: {
        kind: "json-ld",
        fileName: `${FILE_BASE}.jsonld`,
        mime: "application/ld+json",
        content: `${JSON.stringify(exportJsonLd(session, schema), null, 2)}\n`,
      },
      whatsapp,
    };
  } catch (error) {
    if (error instanceof ExportError) return { ok: false, code: error.code };
    throw error;
  }
}
