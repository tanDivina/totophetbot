import type { LoadedSchema, Session } from "@totophetbot/skeleton";
import { exportCard } from "../export/card.js";
import { ExportError, type ExportErrorCode } from "../export/guard.js";
import { exportJson } from "../export/json.js";
import type { Lang } from "../labels.js";

// Everything the review screen can copy or download, built by the app's export templates from
// the approved record. Each template goes through the skeleton export guard, so a session that
// is not approved, or changed after approval, produces no text at all (R5.5, R5.6).

export type ExportKind = "markdown" | "json";

export interface ExportFile {
  kind: ExportKind;
  fileName: string;
  mime: string;
  content: string;
}

export type ExportBundle = { ok: true; card: ExportFile; json: ExportFile } | { ok: false; code: ExportErrorCode };

export const FILE_BASE = "family-recipe";

/** Build both exports. Returns the guard's refusal code instead of throwing it. */
export function buildExports(session: Session, schema: LoadedSchema, lang: Lang): ExportBundle {
  try {
    return {
      ok: true,
      card: {
        kind: "markdown",
        fileName: `${FILE_BASE}.md`,
        mime: "text/markdown",
        content: exportCard(session, schema, lang),
      },
      json: {
        kind: "json",
        fileName: `${FILE_BASE}.json`,
        mime: "application/json",
        content: exportJson(session, schema),
      },
    };
  } catch (error) {
    if (error instanceof ExportError) return { ok: false, code: error.code };
    throw error;
  }
}
