import { answer, checkRecord, createSession, propose, type Session } from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import {
  EMPTY_SOURCES,
  countProposed,
  currentDraft,
  isRulesDocumentName,
  keepDocumentProposals,
  normalizeDraft,
  normalizeSources,
  proposeRepoUrl,
  repoDocuments,
  rulesDocuments,
  type DraftState,
} from "../src/web/sources.js";
import { devpostSchema } from "../src/web/schema.js";
import { DOCUMENTS, FACTS, REPO_URL, SOURCE, approvedSession, pinnedSchema } from "./helpers/web.js";

const RULES = [
  { name: "rules: Eligibility", text: "Entries must be written in English." },
  { name: "rules: What to submit", text: "A demo video that is under 3 minutes long." },
];

function withDocuments(): Session {
  return createSession(devpostSchema, { language: "en", documents: [...DOCUMENTS, ...RULES] });
}

describe("proposeRepoUrl", () => {
  it("proposes the link the person typed, for them to confirm", () => {
    const session = proposeRepoUrl(createSession(pinnedSchema(), { language: "en" }), "  github.com/example/lantern-guide ", REPO_URL);
    expect(session.fields["/repoUrl"]).toEqual({
      status: "proposed",
      value: REPO_URL,
      source: { kind: "reply", turn: 0, quote: "github.com/example/lantern-guide" },
      reason: "inferred",
      assumption: "You gave this link on the first screen.",
    });
  });
});

describe("keepDocumentProposals", () => {
  it("keeps a value a repo file stated, as a proposal", () => {
    const before = withDocuments();
    const after = propose(before, "/license", "MIT", { kind: "document", turn: 1, quote: "MIT License" }, "needs-confirmation");
    const merged = keepDocumentProposals(before, after, RULES.map((d) => d.name));
    expect(merged.fields["/license"]).toMatchObject({
      status: "proposed",
      value: "MIT",
      reason: "needs-confirmation",
      source: { kind: "document", turn: 1, quote: "MIT License" },
    });
    expect(countProposed(merged)).toBe(1);
  });

  it("drops a value from the rules, because the rules are about the contest", () => {
    const before = withDocuments();
    const after = propose(before, "/whatItDoes", "Entries in English", { kind: "document", turn: 2, quote: "English" }, "needs-confirmation");
    expect(keepDocumentProposals(before, after, RULES.map((d) => d.name))).toEqual(before);
  });

  it("drops answers the model took from the pre-fill reply, and skips", () => {
    const before = withDocuments();
    const after = answer(before, "/projectName", "Invented", { kind: "reply", turn: 0, quote: "Invented" });
    const merged = keepDocumentProposals(before, after, []);
    expect(merged.fields["/projectName"]).toEqual({ status: "empty" });
    expect(merged).toEqual(before);
  });

  it("never replaces a field that already has a state", () => {
    const base = proposeRepoUrl(createSession(devpostSchema, { language: "en", documents: DOCUMENTS }), REPO_URL, REPO_URL);
    const after = propose(base, "/repoUrl", "https://github.com/other/thing", { kind: "document", turn: 0, quote: "x" }, "needs-confirmation");
    const merged = keepDocumentProposals(base, after, []);
    expect(merged.fields["/repoUrl"]).toMatchObject({ status: "proposed", value: REPO_URL });
  });

  it("ignores a proposal that points at a document that does not exist", () => {
    const before = withDocuments();
    const after = propose(before, "/license", "MIT", { kind: "document", turn: 9, quote: "MIT" }, "needs-confirmation");
    expect(keepDocumentProposals(before, after, [])).toEqual(before);
  });
});

describe("documents", () => {
  it("tells rules documents from repo documents by the names saved with the sources", () => {
    const session = withDocuments();
    const names = RULES.map((d) => d.name);
    expect(rulesDocuments(session, names)).toEqual(RULES);
    expect(repoDocuments(session, names)).toEqual(DOCUMENTS);
  });

  it("names rules documents as readRulesText does", () => {
    expect(isRulesDocumentName("rules")).toBe(true);
    expect(isRulesDocumentName("rules: Judging")).toBe(true);
    expect(isRulesDocumentName("README.md")).toBe(false);
    expect(isRulesDocumentName(".kiro/steering/rules.md")).toBe(false);
  });
});

describe("normalizeSources", () => {
  it("gives the empty sources for anything that is not an object", () => {
    for (const raw of [undefined, null, "x", 3, []]) expect(normalizeSources(raw)).toEqual(EMPTY_SOURCES);
  });

  it("keeps good values and drops bad ones one by one", () => {
    const state = normalizeSources({
      repoUrlInput: "github.com/example/lantern-guide",
      rulesMode: "url",
      rulesText: 5,
      rulesUrl: "https://x.devpost.com/rules",
      facts: FACTS,
      rulesDocNames: ["rules", 3],
      requirements: [
        { id: "r1", text: "t", quote: "q", document: "rules", check: { type: "manual" } },
        { id: "r2", text: "t", quote: "q", document: "rules", check: { type: "fieldNumber", path: "/x", op: "sideways", value: 1 } },
      ],
      checklist: "ready",
      messages: [{ tone: "ok", text: "Read." }, { tone: "loud", text: "x" }],
    });
    expect(state.repoUrlInput).toBe("github.com/example/lantern-guide");
    expect(state.rulesMode).toBe("url");
    expect(state.rulesText).toBe("");
    expect(state.rulesUrl).toBe("https://x.devpost.com/rules");
    expect(state.facts).toEqual(FACTS);
    expect(state.rulesDocNames).toEqual([]);
    expect(state.requirements.map((r) => r.id)).toEqual(["r1"]);
    expect(state.checklist).toBe("ready");
    expect(state.messages).toEqual([{ tone: "ok", text: "Read." }]);
  });

  it("does not claim a checklist that has no requirements", () => {
    expect(normalizeSources({ checklist: "ready" }).checklist).toBe("none");
    expect(normalizeSources({ checklist: "failed" }).checklist).toBe("failed");
  });

  it("drops repo facts that are damaged", () => {
    expect(normalizeSources({ facts: { ...FACTS, kiro: { specs: 1 } } }).facts).toBeUndefined();
    expect(normalizeSources({ facts: { ...FACTS, isPublic: false } }).facts).toBeUndefined();
  });
});

describe("drafts", () => {
  const DRAFT: DraftState = { text: "A story", recordHash: "", acknowledged: [], edited: false };

  it("normalizeDraft needs text and a hash, and removes duplicate keys", () => {
    expect(normalizeDraft({ text: "t" })).toBeNull();
    expect(normalizeDraft(null)).toBeNull();
    expect(normalizeDraft({ text: "t", recordHash: "h", acknowledged: ["a", "a", "b"], edited: true })).toEqual({
      text: "t",
      recordHash: "h",
      acknowledged: ["a", "b"],
      edited: true,
    });
    expect(normalizeDraft({ text: "t", recordHash: "h", acknowledged: "a" })).toEqual({
      text: "t",
      recordHash: "h",
      acknowledged: [],
      edited: false,
    });
  });

  it("currentDraft belongs to the approval it was written from", () => {
    const session = approvedSession();
    const hash = session.approval?.hash ?? "";
    expect(hash).not.toBe("");
    const draft = { ...DRAFT, recordHash: hash };
    expect(currentDraft(session, draft)).toBe(draft);
    expect(currentDraft(session, { ...draft, recordHash: "other" })).toBeNull();
    expect(currentDraft(session, null)).toBeNull();
    expect(currentDraft(null, draft)).toBeNull();
  });

  it("currentDraft is gone while the record is open for changes", () => {
    const approved = approvedSession();
    const draft = { ...DRAFT, recordHash: approved.approval?.hash ?? "" };
    // Any change drops the approval; the draft is stale until the person approves again.
    const edited = checkRecord(answer({ ...approved, step: "interviewing" }, "/tagline", "Changed", SOURCE), devpostSchema);
    expect(currentDraft(edited, draft)).toBeNull();
  });
});
