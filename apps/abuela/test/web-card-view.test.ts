import { describe, expect, it } from "vitest";
import { parseCard } from "../src/web/card-view.js";
import { exportCard } from "../src/export/card.js";
import { sampleSession, schema } from "./helpers/approved.js";

describe("parseCard", () => {
  it("reads the title, headings, lists and plain lines of a real recipe card", () => {
    const blocks = parseCard(exportCard(sampleSession("en"), schema, "en"));

    expect(blocks[0]).toEqual({ kind: "title", text: "Arroz con leche de la Abuela Lola" });
    expect(blocks).toContainEqual({
      kind: "text",
      lines: ["Taught by: Abuela Lola", "Taught when: in the nineties"],
    });
    expect(blocks).toContainEqual({ kind: "heading", text: "Ingredients" });
    expect(blocks).toContainEqual({
      kind: "list",
      ordered: false,
      items: ["canela: una ramita (1 rama)", "sal: un puñito", "arroz: 1 cup"],
    });
    expect(blocks).toContainEqual({ kind: "heading", text: "Steps" });
    expect(blocks).toContainEqual({
      kind: "list",
      ordered: true,
      items: ["Wash the rice.", "Simmer with the cinnamon.", "Add milk slowly."],
    });
    expect(blocks).toContainEqual({ kind: "text", lines: ["Servings: 6"] });
    expect(blocks).toContainEqual({ kind: "heading", text: "The story" });
  });

  it("keeps the person's own words next to the confirmed amount on the same line", () => {
    const text = parseCard(exportCard(sampleSession("es"), schema, "es"))
      .flatMap((b) => (b.kind === "list" ? b.items : []))
      .join("\n");
    expect(text).toContain("canela: una ramita (1 rama)");
    expect(text).toContain("sal: un puñito");
  });

  it("writes the headings in the session language", () => {
    const headings = parseCard(exportCard(sampleSession("es"), schema, "es"))
      .filter((b) => b.kind === "heading")
      .map((b) => (b.kind === "heading" ? b.text : ""));
    expect(headings).toContain("Ingredientes");
    expect(headings).toContain("Pasos");
  });

  it("starts a new list, or a new block, when the kind of line changes or a blank line comes", () => {
    expect(parseCard("- a\n- b\n\n- c\n1. one\n2. two\nplain")).toEqual([
      { kind: "list", ordered: false, items: ["a", "b"] },
      { kind: "list", ordered: false, items: ["c"] },
      { kind: "list", ordered: true, items: ["one", "two"] },
      { kind: "text", lines: ["plain"] },
    ]);
  });

  it("returns no blocks for an empty document, and reads Windows line breaks", () => {
    expect(parseCard("")).toEqual([]);
    expect(parseCard("\n\n  \n")).toEqual([]);
    expect(parseCard("# A\r\n\r\n- b\r\n")).toEqual([
      { kind: "title", text: "A" },
      { kind: "list", ordered: false, items: ["b"] },
    ]);
  });

  it("leaves anything it does not understand as plain text, never as markup", () => {
    const blocks = parseCard('<script>alert(1)</script>\n[x](http://example.com) **bold** #nospace');
    expect(blocks).toEqual([
      { kind: "text", lines: ["<script>alert(1)</script>", "[x](http://example.com) **bold** #nospace"] },
    ]);
  });
});
