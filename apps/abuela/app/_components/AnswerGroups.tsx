import type { FieldPath } from "@totophetbot/skeleton";
import type { Lang } from "../../src/labels.js";
import { groupRows, ingredientName, rowLabel, rowValue, type AnswerRow } from "../../src/web/rows.js";
import type { Strings } from "../../src/web/strings.js";

interface Props {
  rows: readonly AnswerRow[];
  lang: Lang;
  t: Strings;
  onChange: (path: FieldPath) => void;
}

function Rows({ rows, lang, t, onChange }: Props) {
  return (
    <dl className="answers">
      {rows.map((row) => {
        const label = rowLabel(row.path, lang);
        const value = rowValue(row);
        const isWords = row.path.endsWith("/original_words");
        return (
          <div className="answer" key={row.path}>
            <dt>{label}</dt>
            <dd className={isWords ? "answer-words" : undefined}>
              {value === undefined ? <span className="muted">{t.skipped}</span> : value}
            </dd>
            <button type="button" className="link-button" onClick={() => onChange(row.path)} aria-label={t.changeFor(label)}>
              {t.change}
            </button>
          </div>
        );
      })}
    </dl>
  );
}

/** Answers grouped under the dish, each ingredient and the rest, each with a Change button. */
export function AnswerGroups(props: Props) {
  const grouped = groupRows(props.rows);
  return (
    <div className="groups">
      {grouped.dish.length > 0 ? (
        <section className="group">
          <h3 className="group-title">{props.t.dishHeading}</h3>
          <Rows {...props} rows={grouped.dish} />
        </section>
      ) : null}
      {grouped.ingredients.map((group) => (
        <section className="group" key={group.index}>
          <h3 className="group-title">{props.t.ingredientHeading(group.index + 1, ingredientName(group.rows))}</h3>
          <Rows {...props} rows={group.rows} />
        </section>
      ))}
      {grouped.more.length > 0 ? (
        <section className="group">
          <h3 className="group-title">{props.t.moreHeading}</h3>
          <Rows {...props} rows={grouped.more} />
        </section>
      ) : null}
    </div>
  );
}
