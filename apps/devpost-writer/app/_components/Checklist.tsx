import type { LoadedSchema, Session } from "@totophetbot/skeleton";
import type { ChecklistItem } from "../../src/checklist/index.js";
import { STATUS_LABEL, countStatuses, detailText, summaryLine } from "../../src/web/checklist-view.js";
import { COPY } from "../../src/web/copy.js";
import type { ChecklistState } from "../../src/web/sources.js";
import { CheckIcon, CrossIcon, QuestionIcon } from "./Icons";

interface Props {
  items: readonly ChecklistItem[];
  state: ChecklistState;
  session: Session;
  schema: LoadedSchema;
}

function StatusIcon({ status }: { status: ChecklistItem["status"] }) {
  if (status === "met") return <CheckIcon />;
  if (status === "missing") return <CrossIcon />;
  return <QuestionIcon />;
}

/**
 * The rules checklist. Statuses and evidence come from buildChecklist, which code runs on the
 * confirmed answers and the repo facts. Each status is written out, so colour is never the only cue.
 */
export function Checklist({ items, state, session, schema }: Props) {
  return (
    <section aria-labelledby="checklist-title">
      <h2 className="section-title" id="checklist-title">
        {COPY.checklistTitle}
      </h2>

      {items.length === 0 ? (
        <p className="muted">{state === "failed" ? COPY.checklistFailed : COPY.checklistNone}</p>
      ) : (
        <>
          <p className="small muted">
            {summaryLine(countStatuses(items))}. {COPY.checklistNote}
          </p>
          <ul className="checklist">
            {items.map((item) => (
              <li className={`check-item ${item.status}`} key={item.requirement.id}>
                <span className={`status ${item.status}`}>
                  <StatusIcon status={item.status} />
                  {STATUS_LABEL[item.status]}
                </span>
                <div className="check-body">
                  <p className="check-text">{item.requirement.text}</p>
                  <p className="small muted">{detailText(item, session, schema)}</p>
                  <p className="small muted check-quote">
                    {COPY.quoteFrom(item.requirement.document)}: &ldquo;{item.requirement.quote}&rdquo;
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
