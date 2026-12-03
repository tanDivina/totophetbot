import { amountPhrase, type AmountCard as AmountCardData } from "../../src/web/amounts.js";
import type { Strings } from "../../src/web/strings.js";

interface Props {
  card: AmountCardData;
  t: Strings;
  busy: boolean;
  onSkip: () => void;
  onConfirm: () => void;
}

/**
 * A proposed amount and unit for one ingredient, shown next to the exact words the person used
 * for it. One button confirms what is proposed. Nothing is confirmed without that tap.
 */
export function AmountCard({ card, t, busy, onSkip, onConfirm }: Props) {
  const phrase = amountPhrase(card);
  return (
    <li className="card question" data-kind="amount">
      <p className="question-text">{t.amountHeading(card.n, card.name)}</p>
      <dl className="amount-compare">
        {card.words !== undefined ? (
          <div className="amount-line">
            <dt>{t.amountYourWords}</dt>
            <dd className="amount-words">&ldquo;{card.words}&rdquo;</dd>
          </div>
        ) : null}
        {phrase !== undefined ? (
          <div className="amount-line">
            <dt>{t.amountProposed}</dt>
            <dd className="amount-value">{phrase}</dd>
          </div>
        ) : null}
      </dl>
      {card.assumption !== undefined ? <p className="small muted">{t.amountAssumed(card.assumption)}</p> : null}
      <p className="small muted">{t.amountAsk}</p>
      <div className="actions">
        <button type="button" className="button primary" disabled={busy} onClick={onConfirm}>
          {t.confirmYes}
        </button>
        <button type="button" className="button quiet" disabled={busy} onClick={onSkip}>
          {t.skip}
        </button>
      </div>
    </li>
  );
}
