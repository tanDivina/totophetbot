import type { LoadedSchema, Session } from "@totophetbot/skeleton";
import { ExportError, exportFiles, type ExportErrorCode, type ExportFile, type ExportFormat } from "../export/index.js";
import type { Lang } from "../labels.js";

// Everything the review screen can copy or download, built by the app's export templates from
// the approved record. Each template goes through the skeleton export guard, so a session that is
// not approved, or changed after approval, produces no text at all (R6.5).

export type ExportBundle =
  | { ok: true; files: Record<ExportFormat, ExportFile> }
  | { ok: false; code: ExportErrorCode };

/** Build every export. Returns the guard's refusal code instead of throwing it. */
export function buildExports(session: Session, schema: LoadedSchema, lang: Lang): ExportBundle {
  try {
    return { ok: true, files: exportFiles(session, schema, lang) };
  } catch (error) {
    if (error instanceof ExportError) return { ok: false, code: error.code };
    throw error;
  }
}
