import { parseCard } from "../../src/web/card-view.js";

interface Props {
  /** The Markdown written by the card builder. */
  markdown: string;
}

/**
 * The recipe card as readable text. Every line is drawn as a text node inside a plain element,
 * so nothing the person typed can become markup.
 */
export function RecipeCardView({ markdown }: Props) {
  const blocks = parseCard(markdown);
  return (
    <div className="paper">
      {blocks.map((block, i) => {
        switch (block.kind) {
          case "title":
            return (
              <h3 className="paper-title" key={i}>
                {block.text}
              </h3>
            );
          case "heading":
            return (
              <h4 className="paper-heading" key={i}>
                {block.text}
              </h4>
            );
          case "list": {
            const items = block.items.map((item, j) => <li key={j}>{item}</li>);
            return block.ordered ? (
              <ol className="paper-list" key={i}>
                {items}
              </ol>
            ) : (
              <ul className="paper-list" key={i}>
                {items}
              </ul>
            );
          }
          case "text":
            return (
              <p className="paper-text" key={i}>
                {block.lines.map((line, j) => (
                  <span key={j}>
                    {j > 0 ? <br /> : null}
                    {line}
                  </span>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}
