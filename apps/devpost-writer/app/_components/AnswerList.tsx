import type { LoadedSchema, Session } from "@totophetbot/skeleton";
import { COPY } from "../../src/web/copy.js";
import { displayValue, fieldLabel, type AnswerRow } from "../../src/web/rows.js";

interface Props {
  rows: readonly AnswerRow[];
  session: Session;
  schema: LoadedSchema;
  onChange: (path: string) => void;
}

/** The answers, one row each, each with a Change button. */
export function AnswerList({ rows, session, schema, onChange }: Props) {
  return (
    <dl className="answers">
      {rows.map((row) => {
        const label = fieldLabel(schema, session, row.path);
        return (
          <div className="answer" key={row.path}>
            <dt>{label}</dt>
            <dd>{row.status === "confirmed" ? displayValue(row.value) : <span className="muted">{COPY.skipped}</span>}</dd>
            <button type="button" className="link-button" onClick={() => onChange(row.path)} aria-label={COPY.changeFor(label)}>
              {COPY.change}
            </button>
          </div>
        );
      })}
    </dl>
  );
}
