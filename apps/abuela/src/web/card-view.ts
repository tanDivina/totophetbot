// Reads the Markdown the card builder writes into blocks that the page draws as plain text
// elements. The page never turns Markdown into HTML, so nothing the person typed can become
// markup. This only understands what src/export/card.ts writes: a title, headings, bullet lists,
// numbered lists and plain lines. Any other line is shown as plain text.

export type CardBlock =
  | { kind: "title"; text: string }
  | { kind: "heading"; text: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "text"; lines: string[] };

const TITLE = /^# (.*)$/;
const HEADING = /^## (.*)$/;
const BULLET = /^- (.*)$/;
const NUMBERED = /^\d+\. (.*)$/;

export function parseCard(markdown: string): CardBlock[] {
  const blocks: CardBlock[] = [];
  /** The block that the next line may continue: a list or a run of plain lines. */
  let open = undefined as CardBlock | undefined;

  for (const line of markdown.replace(/\r\n?/g, "\n").split("\n")) {
    if (line.trim() === "") {
      open = undefined;
      continue;
    }

    const titleText = TITLE.exec(line)?.[1];
    if (titleText !== undefined) {
      blocks.push({ kind: "title", text: titleText });
      open = undefined;
      continue;
    }

    const headingText = HEADING.exec(line)?.[1];
    if (headingText !== undefined) {
      blocks.push({ kind: "heading", text: headingText });
      open = undefined;
      continue;
    }

    const bulletText = BULLET.exec(line)?.[1];
    if (bulletText !== undefined) {
      if (open?.kind === "list" && !open.ordered) {
        open.items.push(bulletText);
      } else {
        open = { kind: "list", ordered: false, items: [bulletText] };
        blocks.push(open);
      }
      continue;
    }

    const numberedText = NUMBERED.exec(line)?.[1];
    if (numberedText !== undefined) {
      if (open?.kind === "list" && open.ordered) {
        open.items.push(numberedText);
      } else {
        open = { kind: "list", ordered: true, items: [numberedText] };
        blocks.push(open);
      }
      continue;
    }

    if (open?.kind === "text") {
      open.lines.push(line);
    } else {
      open = { kind: "text", lines: [line] };
      blocks.push(open);
    }
  }
  return blocks;
}
