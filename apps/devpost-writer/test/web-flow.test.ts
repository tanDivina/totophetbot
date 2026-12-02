import { propose, reopen, skip, checkRecord, createSession, type FieldPath, type Session } from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import {
  EMPTY_FLOW,
  OPTIONAL_BATCH,
  forceField,
  normalizeFlow,
  resolvePrompt,
  settleAsked,
  type Prompt,
} from "../src/web/flow.js";
import { devpostSchema } from "../src/web/schema.js";
import { FIX_RULE_NOTE } from "../src/web/questions.js";
import { DOCUMENTS, approvedSession, checkedSession } from "./helpers/web.js";

const schema = devpostSchema;

const optionalPaths = (session: Session): FieldPath[] =>
  schema.fields(session).filter((f) => !f.required).map((f) => f.path);

function questionsOf(prompt: Prompt): string[] {
  if (prompt.kind !== "ask" && prompt.kind !== "optional") throw new Error(`expected questions, got ${prompt.kind}`);
  return prompt.questions.map((q) => q.path);
}

describe("resolvePrompt: the planner questions", () => {
  it("starts with up to three required questions, in schema order", () => {
    const session = checkRecord(createSession(schema, { language: "en" }), schema);
    const prompt = resolvePrompt(session, schema, EMPTY_FLOW);
    expect(prompt.kind).toBe("ask");
    expect(questionsOf(prompt)).toEqual(["/projectName", "/tagline", "/inspiration"]);
    if (prompt.kind !== "ask") return;
    expect(prompt.questions[0]?.text).toBe("What is your project called?");
    expect(prompt.questions[0]?.examples).toEqual(["Tot op het Bot"]);
    expect(prompt.questions[0]?.label).toBe("Project name");
  });

  it("asks a value found in a source as a question to confirm, with the file name", () => {
    let session = createSession(schema, { language: "en", documents: DOCUMENTS });
    session = propose(session, "/license", "MIT", { kind: "document", turn: 1, quote: "MIT License" }, "needs-confirmation");
    session = checkRecord(session, schema);
    const prompt = resolvePrompt(session, schema, EMPTY_FLOW);
    if (prompt.kind !== "ask") throw new Error("expected questions");
    const first = prompt.questions[0];
    expect(first?.path).toBe("/license");
    expect(first?.kind).toBe("confirm");
    expect(first?.text).toBe("Is this right for License?");
    expect(first?.proposed).toEqual({ value: "MIT", from: "LICENSE", quote: "MIT License" });
  });

  it("says where a value the person gave themselves came from", () => {
    let session = createSession(schema, { language: "en" });
    session = propose(session, "/license", "MIT", { kind: "reply", turn: 0, quote: "mit" }, "inferred", "You said it is open");
    const prompt = resolvePrompt(checkRecord(session, schema), schema, EMPTY_FLOW);
    if (prompt.kind !== "ask") throw new Error("expected questions");
    expect(prompt.questions[0]?.proposed).toEqual({
      value: "MIT",
      from: "what you said",
      quote: "mit",
      assumption: "You said it is open",
    });
  });

  it("leaves a skipped required field alone and moves on", () => {
    let session = createSession(schema, { language: "en" });
    session = skip(session, "/projectName");
    const prompt = resolvePrompt(checkRecord(session, schema), schema, EMPTY_FLOW);
    expect(questionsOf(prompt)[0]).toBe("/tagline");
  });
});

describe("resolvePrompt: after the required fields", () => {
  it("asks the optional details three at a time, once each", () => {
    const session = checkedSession();
    expect(session.step).toBe("approval");
    const optional = optionalPaths(session);
    expect(optional.length).toBeGreaterThan(OPTIONAL_BATCH);

    let flow = EMPTY_FLOW;
    const shown: string[] = [];
    for (let guard = 0; guard < 20; guard++) {
      const prompt = resolvePrompt(session, schema, flow);
      if (prompt.kind === "review") break;
      expect(prompt.kind).toBe("optional");
      const paths = questionsOf(prompt);
      expect(paths.length).toBeLessThanOrEqual(OPTIONAL_BATCH);
      shown.push(...paths);
      flow = settleAsked(flow, paths);
    }
    expect([...shown].sort()).toEqual([...optional].sort());
    expect(new Set(shown).size).toBe(shown.length);
    expect(resolvePrompt(session, schema, flow).kind).toBe("review");
  });

  it("asks what an unknown checklist item needs first, and marks it as a checklist question", () => {
    const session = checkedSession();
    const prompt = resolvePrompt(session, schema, EMPTY_FLOW, ["/videoLengthSeconds", "/demoUrl"]);
    expect(prompt.kind).toBe("optional");
    if (prompt.kind !== "optional") return;
    expect(prompt.reason).toBe("checklist");
    expect(questionsOf(prompt)).toEqual(["/videoLengthSeconds", "/demoUrl"]);

    // Asked once. A field that is still empty is not asked again for the checklist.
    const flow = settleAsked(EMPTY_FLOW, ["/videoLengthSeconds", "/demoUrl"]);
    const next = resolvePrompt(session, schema, flow, ["/videoLengthSeconds", "/demoUrl"]);
    if (next.kind !== "optional") throw new Error("expected the other optional questions");
    expect(next.reason).toBe("details");
    expect(questionsOf(next)).not.toContain("/demoUrl");
  });

  it("ignores a checklist field that already has an answer", () => {
    const session = checkedSession(schema, { "/demoUrl": "https://lantern.example.com" });
    const prompt = resolvePrompt(session, schema, EMPTY_FLOW, ["/demoUrl"]);
    if (prompt.kind !== "optional") throw new Error("expected optional questions");
    expect(prompt.reason).toBe("details");
    expect(questionsOf(prompt)).not.toContain("/demoUrl");
  });

  it("asks a field the person chose to change, even when it is optional", () => {
    let session = checkedSession(schema, { "/demoUrl": "https://lantern.example.com" });
    session = checkRecord(reopen(session, "/demoUrl"), schema);
    const flow = forceField(settleAsked(EMPTY_FLOW, optionalPaths(session)), "/demoUrl");
    const prompt = resolvePrompt(session, schema, flow);
    expect(prompt.kind).toBe("ask");
    expect(questionsOf(prompt)).toEqual(["/demoUrl"]);
  });

  it("asks a required field again when the person changes it", () => {
    let session = checkedSession();
    session = checkRecord(reopen(session, "/tagline"), schema);
    const prompt = resolvePrompt(session, schema, forceField(EMPTY_FLOW, "/tagline"));
    expect(prompt.kind).toBe("ask");
    expect(questionsOf(prompt)).toEqual(["/tagline"]);
  });

  it("explains an answer that does not fit, and shows the earlier one", () => {
    // A confirmed tagline over the limit fails the whole-record check, so the planner asks it again.
    const session = checkedSession(schema, { "/tagline": "x".repeat(201) });
    const prompt = resolvePrompt(session, schema, EMPTY_FLOW);
    if (prompt.kind !== "ask") throw new Error("expected questions");
    const question = prompt.questions[0];
    expect(question?.path).toBe("/tagline");
    expect(question?.kind).toBe("fix-invalid");
    expect(question?.note).toBe(FIX_RULE_NOTE);
    expect(question?.current).toBe("x".repeat(201));
  });

  it("goes straight to the review for an approved session", () => {
    const session = approvedSession();
    const prompt = resolvePrompt(session, schema, EMPTY_FLOW);
    expect(prompt.kind).toBe("review");
    if (prompt.kind === "review") expect(prompt.summary.record["projectName"]).toBe("Lantern Guide");
  });
});

describe("flow bookkeeping", () => {
  it("settleAsked records fields as asked and drops them from forced", () => {
    const flow = settleAsked(forceField(EMPTY_FLOW, "/demoUrl"), ["/demoUrl", "/videoUrl"]);
    expect(flow).toEqual({ optionalAsked: ["/demoUrl", "/videoUrl"], forced: [] });
  });

  it("forceField adds once and keeps the list sorted", () => {
    const flow = forceField(forceField(forceField(EMPTY_FLOW, "/tagline"), "/demoUrl"), "/tagline");
    expect(flow.forced).toEqual(["/demoUrl", "/tagline"]);
  });

  it("normalizeFlow turns anything malformed into an empty list", () => {
    expect(normalizeFlow(undefined)).toEqual(EMPTY_FLOW);
    expect(normalizeFlow({ optionalAsked: "x", forced: [1] })).toEqual(EMPTY_FLOW);
    expect(normalizeFlow({ optionalAsked: ["/b", "/a", "/a"], forced: ["/c"] })).toEqual({
      optionalAsked: ["/a", "/b"],
      forced: ["/c"],
    });
  });
});
