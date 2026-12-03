import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { exportCard } from "../src/export/card.js";
import { LABELS, type Lang } from "../src/labels.js";
import { approvedSession, schema } from "./helpers/approved.js";

// The only property-based test in the abuela app (R9.6).
//
// Each tested field is either confirmed with a generated value or skipped. Every confirmed
// value is a unique token (field prefix plus random letters), so a value can never be
// mistaken for a label or for another field's value.

type Kind = "line" | "section" | "title";
interface Field {
  path: string;
  label: keyof (typeof LABELS)["en"];
  kind: Kind;
  make: (token: string) => unknown;
  /** Text expected in the card for a confirmed value. */
  shown: (token: string) => string;
}

const plain = (token: string): string => token;
const FIELDS: readonly Field[] = [
  { path: "/recipe/dishName", label: "dishName", kind: "title", make: plain, shown: plain },
  { path: "/recipe/taughtBy", label: "taughtBy", kind: "line", make: plain, shown: plain },
  { path: "/recipe/taughtWhen", label: "taughtWhen", kind: "line", make: plain, shown: plain },
  { path: "/recipe/ingredients/0/name", label: "ingredients", kind: "section", make: plain, shown: plain },
  { path: "/recipe/steps", label: "steps", kind: "section", make: (t) => [t], shown: plain },
  { path: "/recipe/story", label: "story", kind: "section", make: plain, shown: plain },
  { path: "/recipe/madeWhen", label: "madeWhen", kind: "line", make: plain, shown: plain },
  { path: "/recipe/tips", label: "tips", kind: "section", make: plain, shown: plain },
  { path: "/recipe/photoCaption", label: "photoCaption", kind: "line", make: plain, shown: plain },
];

const token = fc.stringMatching(/^[a-z]{3,10}$/);
const choice = fc.oneof(fc.constant(null), token);
const servingsChoice = fc.oneof(fc.constant(null), fc.integer({ min: 1, max: 99 }));

describe("recipe card", () => {
  it("shows every confirmed field and no skipped field", () => {
    /**
     * **Feature: abuela, Property 1: For all Approved_Records, every confirmed field appears in the Recipe_Card and no skipped field appears in the Recipe_Card.**
     *
     * **Validates: Requirements 6.4, 6.6, 9.6**
     */
    fc.assert(
      fc.property(
        fc.constantFrom<Lang>("en", "es"),
        fc.tuple(...FIELDS.map(() => choice)),
        servingsChoice,
        (lang, picks, servings) => {
          const values: Record<string, unknown> = {};
          const skipped: string[] = [];
          FIELDS.forEach((field, i) => {
            const pick = picks[i];
            if (pick === null) skipped.push(field.path);
            else values[field.path] = field.make(`f${i}${pick}`);
          });
          if (servings === null) skipped.push("/recipe/servings");
          else values["/recipe/servings"] = servings;

          const session = approvedSession({ language: lang, values, skipped });
          const lines = exportCard(session, schema, lang).split("\n");
          const card = lines.join("\n");
          const labels = LABELS[lang];

          const present = (field: Field | "servings"): boolean =>
            field === "servings"
              ? lines.some((l) => l.startsWith(`${labels.servings}:`))
              : field.kind === "title"
                ? lines.some((l) => l.startsWith("# "))
                : field.kind === "section"
                  ? lines.includes(`## ${labels[field.label]}`)
                  : lines.some((l) => l.startsWith(`${labels[field.label]}:`));

          FIELDS.forEach((field, i) => {
            const pick = picks[i];
            if (pick === null) expect(present(field)).toBe(false);
            else {
              expect(card).toContain(field.shown(`f${i}${pick}`));
              expect(present(field)).toBe(true);
            }
          });
          if (servings === null) expect(present("servings")).toBe(false);
          else expect(lines).toContain(`${labels.servings}: ${servings}`);
        },
      ),
      { numRuns: 100 },
    );
  });
});
