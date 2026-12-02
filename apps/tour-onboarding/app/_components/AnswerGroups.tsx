import type { Lang } from "../../src/labels.js";
import type { Strings } from "../../src/web/strings.js";
import { groupRows, rowLabel, rowValue, tourName, type AnswerRow } from "../../src/web/rows.js";

interface Props {
  rows: readonly AnswerRow[];
  lang: Lang;
  t: Strings;
  onChange: (path: string) => void;
}

function Rows({ rows, lang, t, onChange }: Props) {
  return (
    <dl className="answers">
      {rows.map((row) => {
        const label = rowLabel(row.path, lang);
        const value = rowValue(row, lang);
        return (
          <div className="answer" key={row.path}>
            <dt>{label}</dt>
            <dd>{value ?? <span className="muted">{t.skipped}</span>}</dd>
            <button type="button" className="link-button" onClick={() => onChange(row.path)} aria-label={t.changeFor(label)}>
              {t.change}
            </button>
          </div>
        );
      })}
    </dl>
  );
}

/** Answers grouped under the business and each tour, each with a Change button. */
export function AnswerGroups(props: Props) {
  const grouped = groupRows(props.rows);
  return (
    <div className="groups">
      {grouped.operator.length > 0 ? (
        <section className="group">
          <h3 className="group-title">{props.t.operatorHeading}</h3>
          <Rows {...props} rows={grouped.operator} />
        </section>
      ) : null}
      {grouped.tours.map((group) => (
        <section className="group" key={group.index}>
          <h3 className="group-title">{props.t.tourHeading(group.index + 1, tourName(group.rows))}</h3>
          <Rows {...props} rows={group.rows} />
        </section>
      ))}
    </div>
  );
}
