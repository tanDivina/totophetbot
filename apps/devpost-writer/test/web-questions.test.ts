import { createSession, propose, type Question } from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import { FIX_RULE_NOTE, FIX_VALUE_NOTE, frameQuestion, plainQuestion } from "../src/web/questions.js";
import { devpostSchema } from "../src/web/schema.js";
import { DOCUMENTS, SOURCE, checkedSession } from "./helpers/web.js";

const schema = devpostSchema;
const base = () => createSession(schema, { language: "en", documents: DOCUMENTS });

describe("frameQuestion", () => {
  it("uses the schema hint and examples for an ordinary question", () => {
    const question: Question = {
      path: "/builtWith",
      kind: "ask",
      language: "en",
      hint: "List the languages, frameworks, services and tools you built it with.",
      examples: ["TypeScript, Next.js, Amazon Bedrock, Vercel"],
    };
    expect(frameQuestion(question, base(), schema)).toEqual({
      path: "/builtWith",
      kind: "ask",
      label: "Built with",
      text: "List the languages, frameworks, services and tools you built it with.",
      examples: ["TypeScript, Next.js, Amazon Bedrock, Vercel"],
    });
  });

  it("falls back to the field name when the schema has no hint", () => {
    const framed = frameQuestion({ path: "/license", kind: "ask", language: "en" }, base(), schema);
    expect(framed.text).toBe("Tell me about: License.");
    expect(framed.examples).toEqual([]);
  });

  it("shows the value found, where it came from, and the assumption if there is one", () => {
    const session = propose(base(), "/license", "MIT", { kind: "document", turn: 1, quote: "MIT License" }, "needs-confirmation");
    const question: Question = {
      path: "/license",
      kind: "confirm",
      language: "en",
      proposed: { value: "MIT", source: { kind: "document", turn: 1, quote: "MIT License" }, reason: "needs-confirmation" },
    };
    const framed = frameQuestion(question, session, schema);
    expect(framed.text).toBe("Is this right for License?");
    expect(framed.proposed).toEqual({ value: "MIT", from: "LICENSE", quote: "MIT License" });

    const inferred = frameQuestion(
      { ...question, proposed: { value: "MIT", source: SOURCE, reason: "inferred", assumption: "You said it is open." } },
      session,
      schema,
    );
    expect(inferred.proposed).toEqual({ value: "MIT", from: "what you said", quote: SOURCE.quote, assumption: "You said it is open." });
  });

  it("names a source file that is no longer there instead of failing", () => {
    const question: Question = {
      path: "/license",
      kind: "confirm",
      language: "en",
      proposed: { value: "MIT", source: { kind: "document", turn: 7, quote: "MIT" }, reason: "needs-confirmation" },
    };
    expect(frameQuestion(question, base(), schema).proposed?.from).toBe("a source file");
  });

  it("asks the person to pick one of two answers", () => {
    const framed = frameQuestion({ path: "/tagline", kind: "resolve-conflict", language: "en" }, base(), schema);
    expect(framed.text).toBe("You gave two different answers for Tagline. Which one is right?");
  });

  it("explains why an answer is asked again, and shows the earlier one", () => {
    const session = checkedSession(schema, { "/tagline": "x".repeat(201) });
    const byValue = frameQuestion({ path: "/tagline", kind: "fix-invalid", language: "en", invalidBy: "value" }, session, schema);
    expect(byValue.note).toBe(FIX_VALUE_NOTE);
    expect(byValue.current).toBe("x".repeat(201));
    const byRule = frameQuestion({ path: "/tagline", kind: "fix-invalid", language: "en", invalidBy: "rule" }, session, schema);
    expect(byRule.note).toBe(FIX_RULE_NOTE);
    // An empty field has no earlier answer to show.
    const empty = frameQuestion({ path: "/demoUrl", kind: "fix-invalid", language: "en", invalidBy: "rule" }, base(), schema);
    expect(empty.current).toBeUndefined();
  });

  it("names a field inside a group with the group, so 'Specs' reads as a Kiro question", () => {
    const framed = frameQuestion({ path: "/toolUsage/specs", kind: "ask", language: "en" }, base(), schema);
    expect(framed.label).toBe("How Kiro was used: Specs");
  });
});

describe("plainQuestion", () => {
  it("builds an ordinary question for an optional field from its hint", () => {
    const question = plainQuestion(base(), schema, "/videoLengthSeconds");
    expect(question).toMatchObject({
      path: "/videoLengthSeconds",
      kind: "ask",
      language: "en",
      hint: "How long is your demo video, in seconds?",
      examples: ["2 minutes 40 seconds is 160"],
    });
  });
});
