import type { Lang } from "../../src/labels.js";
import { buildSections, rowLabel, rowValue, type AnswerRow } from "../../src/web/rows.js";
import type { Strings } from "../../src/web/strings.js";

interface Props {
  rows: readonly AnswerRow[];
  lang: Lang;
  t: Strings;
  onChange: (path: string) => void;
}

/**
 * Answers grouped for reading: the day, one section per plot (with its harvests), pests, workers,
 * inputs, and the problems and next actions. Every row has a Change button.
 */
export function AnswerSections({ rows, lang, t, onChange }: Props) {
  const sections = buildSections(rows, t);
  return (
    <div className="groups">
      {sections.map((section) => (
        <section className="group" key={section.key}>
          <h3 className="group-title">{section.title}</h3>
          {section.blocks.map((block) => (
            <div className="block" key={block.key}>
              {block.title ? <h4 className="block-title">{block.title}</h4> : null}
              <dl className="answers">
                {block.rows.map((row) => {
                  const label = rowLabel(row.path, lang);
                  const value = rowValue(row, lang);
                  return (
                    <div className="answer" key={row.path}>
                      <dt>{label}</dt>
                      <dd>{value ?? <span className="muted">{t.skipped}</span>}</dd>
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => onChange(row.path)}
                        aria-label={t.changeFor(
                          [section.title, block.title, label].filter((part) => part !== undefined).join(", "),
                        )}
                      >
                        {t.change}
                      </button>
                    </div>
                  );
                })}
              </dl>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
