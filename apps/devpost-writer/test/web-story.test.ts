import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Summary } from "@totophetbot/skeleton";
import type { ClaimFlag } from "../src/story/index.js";
import { devpostSchema } from "../src/web/schema.js";
import {
  FLAG_KIND_LABEL,
  allowedNames,
  flagKey,
  highlightSegments,
  removeEmDashes,
  runClaimCheck,
  sentenceAround,
  splitStory,
  storyOrder,
  unacknowledged,
} from "../src/web/story.js";
import { VALUES } from "./helpers/web.js";

const EM = "\u2014";

describe("storyOrder", () => {
  const confirmed = (path: string, label: string) => ({ path, label, status: "confirmed" as const, value: "x" });
  const summaryOf = (rows: Summary["rows"]): Summary => ({ rows, record: {}, skipped: [], hash: "h" });

  it("gives record keys, not schema paths, so a split section reaches the export", () => {
    const summary = summaryOf([
      confirmed("/inspiration", "Inspiration"),
      { path: "/learned", label: "What we learned", status: "skipped" },
      confirmed("/whatItDoes", "What it does"),
    ]);
    expect(storyOrder(summary)).toEqual([
      { field: "inspiration", label: "Inspiration" },
      { field: "whatItDoes", label: "What it does" },
    ]);
  });

  it("folds nested answers into their top-level field and adds the parent heading once", () => {
    const summary = summaryOf([
      confirmed("/whatsNext", "What's next"),
      confirmed("/toolUsage/specs", "Specs"),
      confirmed("/toolUsage/hooks", "Hooks"),
    ]);
    expect(storyOrder(summary)).toEqual([
      { field: "whatsNext", label: "What's next" },
      { field: "toolUsage", label: "How Kiro was used" },
      { field: "toolUsage", label: "Specs" },
      { field: "toolUsage", label: "Hooks" },
    ]);
    const draft = "What's next\nMore trails\n\nHow Kiro was used\nSpecs\nWe wrote specs.\nHooks\nWe used hooks.";
    expect(splitStory(draft, storyOrder(summary))).toEqual([
      { field: "whatsNext", text: "More trails" },
      { field: "toolUsage", text: "Specs\nWe wrote specs.\nHooks\nWe used hooks." },
    ]);
  });
});

describe("removeEmDashes", () => {
  it("leaves text without an em dash alone", () => {
    expect(removeEmDashes("Plain words, plain text.")).toBe("Plain words, plain text.");
  });

  it("turns a dash between words into a comma", () => {
    expect(removeEmDashes(`We built it ${EM} fast`)).toBe("We built it, fast");
    expect(removeEmDashes(`We built it${EM}fast`)).toBe("We built it, fast");
  });

  it("drops a dash that opens a line, and one before a full stop", () => {
    expect(removeEmDashes(`${EM} First\nSecond ${EM}.`)).toBe("First\nSecond.");
  });

  it("never leaves an em dash behind (property)", () => {
    const part = fc.oneof(fc.string({ maxLength: 12 }), fc.constantFrom(EM, ` ${EM} `, `${EM}\n`, `,${EM}`));
    fc.assert(
      fc.property(fc.array(part, { maxLength: 12 }), (parts) => !removeEmDashes(parts.join("")).includes(EM)),
      { numRuns: 200 },
    );
  });
});

describe("splitStory", () => {
  const order = [
    { field: "inspiration", label: "Inspiration" },
    { field: "whatItDoes", label: "What it does" },
    { field: "accomplishments", label: "Accomplishments that we're proud of" },
  ];

  it("splits on label lines, in any of the usual markdown forms", () => {
    const text = [
      "A line before the first label",
      "Inspiration",
      "We got lost.",
      "Second line.",
      "",
      "## What it does",
      "Shows trails.",
      "**Accomplishments that we\u2019re proud of:**",
      "It works offline.",
    ].join("\n");
    expect(splitStory(text, order)).toEqual([
      { field: "inspiration", text: "We got lost.\nSecond line." },
      { field: "whatItDoes", text: "Shows trails." },
      { field: "accomplishments", text: "It works offline." },
    ]);
  });

  it("starts a section only the first time a label appears", () => {
    const sections = splitStory("Inspiration\nOne\nInspiration\nTwo", order);
    expect(sections).toEqual([{ field: "inspiration", text: "One\nInspiration\nTwo" }]);
  });

  it("leaves out a section with no body, and gives nothing when no label is found", () => {
    expect(splitStory("Inspiration\n\nWhat it does\nShows trails.", order)).toEqual([
      { field: "whatItDoes", text: "Shows trails." },
    ]);
    expect(splitStory("Just a story with no labels.", order)).toEqual([]);
    expect(splitStory("", order)).toEqual([]);
  });

  it("reads Windows line endings", () => {
    expect(splitStory("Inspiration\r\nWe got lost.\r\n", order)).toEqual([{ field: "inspiration", text: "We got lost." }]);
  });
});

describe("highlightSegments", () => {
  const text = "We reached 12345 users and 678 more.";
  const first: ClaimFlag = { kind: "number", text: "12345", location: 11 };
  const second: ClaimFlag = { kind: "number", text: "678", location: 27 };

  it("cuts the text into plain and flagged pieces that join back into the text", () => {
    const segments = highlightSegments(text, [second, first]);
    expect(segments.map((s) => s.text).join("")).toBe(text);
    expect(segments.filter((s) => s.flag).map((s) => s.text)).toEqual(["12345", "678"]);
    expect(segments[0]).toEqual({ text: "We reached " });
  });

  it("returns the whole text as one piece when there is nothing to flag", () => {
    expect(highlightSegments(text, [])).toEqual([{ text }]);
    expect(highlightSegments("", [])).toEqual([]);
  });

  it("ignores a flag whose token is no longer where it was (the text was edited)", () => {
    const moved: ClaimFlag = { kind: "number", text: "12345", location: 3 };
    const beyond: ClaimFlag = { kind: "number", text: "99", location: 500 };
    expect(highlightSegments(text, [moved, beyond])).toEqual([{ text }]);
  });

  it("ignores a flag that overlaps an earlier one", () => {
    const overlap: ClaimFlag = { kind: "number", text: "2345 u", location: 12 };
    const segments = highlightSegments(text, [first, overlap]);
    expect(segments.filter((s) => s.flag)).toHaveLength(1);
    expect(segments.map((s) => s.text).join("")).toBe(text);
  });
});

describe("sentenceAround", () => {
  it("gives the sentence the flag sits in", () => {
    const text = "First sentence. We reached 12345 users! Last.";
    expect(sentenceAround(text, { kind: "number", text: "12345", location: 27 })).toBe("We reached 12345 users!");
  });

  it("stops at a line break, and shortens a very long sentence", () => {
    const text = "Header\nWe reached 12345 users";
    expect(sentenceAround(text, { kind: "number", text: "12345", location: 18 })).toBe("We reached 12345 users");
    const long = `${"word ".repeat(100)}12345`;
    const shortened = sentenceAround(long, { kind: "number", text: "12345", location: long.length - 5 });
    expect(shortened.length).toBeLessThanOrEqual(243);
    expect(shortened.endsWith("...")).toBe(true);
  });
});

describe("flag keys", () => {
  it("keys a flag by kind and lower-case token", () => {
    expect(flagKey({ kind: "product-name", text: "Zorblax", location: 0 })).toBe("product-name:zorblax");
    expect(flagKey({ kind: "url", text: "HTTPS://X.example", location: 3 })).toBe("url:https://x.example");
  });

  it("unacknowledged keeps the flags the person has not kept", () => {
    const flags: ClaimFlag[] = [
      { kind: "number", text: "42", location: 0 },
      { kind: "url", text: "https://x.example", location: 5 },
    ];
    expect(unacknowledged(flags, [])).toEqual(flags);
    expect(unacknowledged(flags, ["number:42"])).toEqual([flags[1]]);
    expect(unacknowledged(flags, ["number:42", "url:https://x.example"])).toEqual([]);
  });

  it("has a plain label for every kind of flag", () => {
    expect(FLAG_KIND_LABEL).toEqual({ number: "Number", url: "Link", "product-name": "Name" });
  });
});

describe("runClaimCheck", () => {
  it("allows the section labels the draft starts each section with", () => {
    const names = allowedNames(devpostSchema);
    for (const label of ["Inspiration", "What it does", "Accomplishments that we're proud of", "Specs", "How Kiro was used"]) {
      expect(names).toContain(label);
    }
    const draft = "Inspiration\nWe got lost on a trail after dark\n\nWhat it does\nShows safe trails at night";
    expect(runClaimCheck(draft, VALUES, devpostSchema)).toEqual({ ok: true, flags: [] });
  });

  it("flags an invented number, link and name", () => {
    const draft =
      "What it does\nWe got lost 42 times. We love Zorblax. Try it at https://made-up.example.net/app today.";
    const result = runClaimCheck(draft, VALUES, devpostSchema);
    expect(result.ok).toBe(false);
    const flagged = result.flags.map((f) => [f.kind, f.text]);
    expect(flagged).toContainEqual(["number", "42"]);
    expect(flagged).toContainEqual(["product-name", "Zorblax"]);
    expect(flagged).toContainEqual(["url", "https://made-up.example.net/app"]);
  });

  it("checks against the approved record only: repo text does not make a claim true", () => {
    // 98765 is in no answer. Nothing else is passed in, so it is flagged.
    expect(runClaimCheck("It has 98765 fans.", VALUES, devpostSchema).flags.map((f) => f.text)).toEqual(["98765"]);
  });
});
