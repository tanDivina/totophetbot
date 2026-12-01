import type { Session } from "./types.js";
import { unescapeSegment } from "../schema/tree.js";

const isIndex = (segment: string): boolean => /^(0|[1-9]\d*)$/.test(segment);

/**
 * Assemble the record from `confirmed` fields only. Skipped, empty, proposed and conflict
 * fields are absent. A segment made only of digits is read as an array index, so a schema
 * should not use all-digit property names. A gap in an array (item 1 filled, item 0 not) is
 * filled with `{}`, so the record validator reports the real problem.
 * Shared by `checkRecord` and `summary.build`.
 */
export function buildRecord(session: Session): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const path of Object.keys(session.fields).sort()) {
    const state = session.fields[path];
    if (!state || state.status !== "confirmed") continue;
    const segments = path.slice(1).split("/");
    let node: unknown = root;
    for (let i = 0; i < segments.length; i++) {
      const raw = segments[i] as string;
      const last = i === segments.length - 1;
      const nextRaw = segments[i + 1];
      const key = isIndex(raw) && Array.isArray(node) ? Number(raw) : unescapeSegment(raw);
      const container = node as Record<string | number, unknown>;
      if (Array.isArray(node) && typeof key === "number") {
        while (node.length < key) node.push({});
      }
      if (last) {
        container[key] = structuredClone(state.value);
      } else {
        const wantArray = nextRaw !== undefined && isIndex(nextRaw);
        const existing = container[key];
        if (typeof existing !== "object" || existing === null) container[key] = wantArray ? [] : {};
        node = container[key];
      }
    }
  }
  return root;
}
