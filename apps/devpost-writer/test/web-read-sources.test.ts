import { answer, propose, resume, serialize } from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import { RULES_PARSE_FAILED, describeRulesError, describeSourceError, readRulesText, validateRequirements } from "../src/sources/index.js";
import type { RepoFacts } from "../src/sources/types.js";
import { ROUTES, type FetchLike } from "../src/web/api.js";
import { COPY } from "../src/web/copy.js";
import { EMPTY_FLOW } from "../src/web/flow.js";
import { PREFILL_REPLY, describeRepoRead, readSources } from "../src/web/read-sources.js";
import { devpostSchema, schemaForRepo } from "../src/web/schema.js";
import { DOCUMENTS, FACTS, REPO_READ, REPO_URL } from "./helpers/web.js";
import { SAMPLE_RULES_TEXT, devpostSchema as plainSchema, recordedRequirementsInput } from "./helpers/rules-fixture.js";

interface Call {
  route: string;
  body: Record<string, unknown>;
}

type Handler = (body: Record<string, any>) => unknown;

/** A fetch stand-in for the five routes. A handler that throws acts like a dropped connection. */
function routes(handlers: Partial<Record<string, Handler>>): { fetchFn: FetchLike; calls: Call[] } {
  const calls: Call[] = [];
  const fetchFn: FetchLike = async (input, init) => {
    const body = JSON.parse(init.body) as Record<string, unknown>;
    calls.push({ route: input, body });
    const handler = handlers[input];
    if (handler === undefined) throw new TypeError(`no handler for ${input}`);
    const json = handler(body);
    return { json: async () => json };
  };
  return { fetchFn, calls };
}

const rulesDocuments = readRulesText(SAMPLE_RULES_TEXT).documents;
const requirements = validateRequirements(recordedRequirementsInput(), rulesDocuments, plainSchema()) ?? [];

const githubOk: Handler = () => ({ ok: true, value: REPO_READ });
const parseOk: Handler = () => ({ ok: true, requirements });

/** What the extract route would send back for the pre-fill call, plus things the model must not get to do. */
const prefillExtract: Handler = (body) => {
  const schema = schemaForRepo(REPO_URL);
  let session = resume(body["session"] as string, schema);
  // From a repo file: kept as a proposal.
  session = propose(session, "/license", "MIT", { kind: "document", turn: 1, quote: "MIT License" }, "needs-confirmation");
  // From the rules (document index 2): the rules are about the contest, so this is dropped.
  session = propose(session, "/whatItDoes", "Entries in English", { kind: "document", turn: 2, quote: "English" }, "needs-confirmation");
  // An answer taken from the pre-fill reply: dropped.
  session = answer(session, "/projectName", "Invented", { kind: "reply", turn: 0, quote: "Invented" });
  return { session: serialize(session), couldNotRead: false, understood: true };
};

const input = {
  repoUrl: "  github.com/example/lantern-guide ",
  rules: { mode: "paste" as const, text: SAMPLE_RULES_TEXT },
};

describe("readSources", () => {
  it("with nothing given makes no request and starts a plain interview", async () => {
    const { fetchFn, calls } = routes({});
    const out = await readSources(fetchFn, { repoUrl: "  ", rules: { mode: "paste", text: "" } });
    expect(calls).toEqual([]);
    expect(out.schema).toBe(devpostSchema);
    expect(out.session.schemaId).toBe(devpostSchema.id);
    expect(out.session.documents).toEqual([]);
    expect(out.sources.messages).toEqual([]);
    expect(out.sources.facts).toBeUndefined();
    expect(out.sources.checklist).toBe("none");
    expect(out.flow).toEqual(EMPTY_FLOW);
  });

  it("reads the repo and the rules, builds the checklist, and pre-fills from the repo files only", async () => {
    const { fetchFn, calls } = routes({
      [ROUTES.githubRead]: githubOk,
      [ROUTES.rulesParse]: parseOk,
      [ROUTES.extract]: prefillExtract,
    });
    const out = await readSources(fetchFn, input);

    expect(calls.map((c) => c.route)).toEqual([ROUTES.githubRead, ROUTES.rulesParse, ROUTES.extract]);
    expect(calls[0]?.body).toEqual({ repoUrl: "github.com/example/lantern-guide" });
    const ruleNames = rulesDocuments.map((d) => d.name);
    expect((calls[1]?.body["documents"] as { name: string }[]).map((d) => d.name)).toEqual(ruleNames);

    // The pre-fill call: a begun turn that asks nothing, a fixed reply, and the repo the schema is pinned to.
    expect(calls[2]?.body["reply"]).toBe(PREFILL_REPLY);
    expect(calls[2]?.body["repoUrl"]).toBe(REPO_URL);
    const sent = resume(calls[2]?.body["session"] as string, schemaForRepo(REPO_URL));
    expect(sent.turns).toEqual([{ index: 0, asked: [] }]);

    // The session uses the schema pinned to the repo, and holds every source as a document.
    expect(out.schema).toBe(schemaForRepo(REPO_URL));
    expect(out.session.schemaId).toBe(out.schema.id);
    expect(out.session.documents.map((d) => d.name)).toEqual([...DOCUMENTS.map((d) => d.name), ...ruleNames]);
    expect(out.session.turns).toEqual([]);

    // Values from sources are proposals, never answers.
    expect(out.session.fields["/license"]).toMatchObject({ status: "proposed", value: "MIT", source: { kind: "document", turn: 1 } });
    expect(out.session.fields["/repoUrl"]).toMatchObject({
      status: "proposed",
      value: REPO_URL,
      source: { kind: "reply", quote: "github.com/example/lantern-guide" },
    });
    expect(out.session.fields["/whatItDoes"]).toEqual({ status: "empty" });
    expect(out.session.fields["/projectName"]).toEqual({ status: "empty" });
    expect(Object.values(out.session.fields).some((s) => s.status === "confirmed")).toBe(false);

    expect(out.sources).toMatchObject({
      repoUrlInput: input.repoUrl,
      rulesMode: "paste",
      rulesText: SAMPLE_RULES_TEXT,
      rulesUrl: "",
      rulesDocNames: ruleNames,
      checklist: "ready",
    });
    expect(out.sources.facts).toEqual(FACTS);
    expect(out.sources.requirements).toEqual(requirements);
    expect(requirements.length).toBeGreaterThan(0);

    expect(out.sources.messages.every((m) => m.tone === "ok")).toBe(true);
    const texts = out.sources.messages.map((m) => m.text);
    expect(texts[0]).toBe(describeRepoRead(REPO_READ));
    expect(texts).toContain(`Read the rules: ${rulesDocuments.length} sections.`);
    expect(texts).toContain(`Found ${requirements.length} requirements for the checklist.`);
    expect(texts).toContain("I found 1 answer in your repo. You confirm each one in the interview.");
  });

  it("tells the person when the repo cannot be read, and carries on without it (R1.4)", async () => {
    const error = { kind: "not-found-or-private" } as const;
    const { fetchFn, calls } = routes({ [ROUTES.githubRead]: () => ({ ok: false, error }) });
    const out = await readSources(fetchFn, { repoUrl: "github.com/example/private", rules: { mode: "paste", text: "" } });
    expect(out.sources.messages).toEqual([{ tone: "problem", text: describeSourceError(error) }]);
    expect(calls.map((c) => c.route)).toEqual([ROUTES.githubRead]);
    expect(out.schema).toBe(devpostSchema);
    expect(out.session.fields["/repoUrl"]).toEqual({ status: "empty" });
    expect(out.sources.facts).toBeUndefined();
    // The link the person typed stays in the form.
    expect(out.sources.repoUrlInput).toBe("github.com/example/private");
  });

  it("carries on when the app server does not answer", async () => {
    const down = () => {
      throw new TypeError("Failed to fetch");
    };
    const { fetchFn } = routes({ [ROUTES.githubRead]: down });
    const out = await readSources(fetchFn, { repoUrl: "github.com/example/lantern-guide", rules: { mode: "paste", text: "" } });
    expect(out.sources.messages).toEqual([{ tone: "problem", text: COPY.repoReadFailedServer }]);
    expect(out.session.step).toBe("interviewing");
  });

  it("reads the rules from a Devpost link, and says so when the page cannot be read", async () => {
    const link = "https://kiroween.devpost.com/rules";
    const good = routes({
      [ROUTES.rulesRead]: () => ({ ok: true, value: { documents: [{ name: "rules", text: "Entries must be public." }] } }),
      [ROUTES.rulesParse]: () => ({ ok: false }),
    });
    const out = await readSources(good.fetchFn, { repoUrl: "", rules: { mode: "url", url: ` ${link} ` } });
    expect(good.calls[0]).toEqual({ route: ROUTES.rulesRead, body: { url: link } });
    expect(out.session.documents).toEqual([{ name: "rules", text: "Entries must be public." }]);
    expect(out.sources).toMatchObject({ rulesMode: "url", rulesUrl: ` ${link} `, rulesText: "", checklist: "failed", requirements: [] });
    expect(out.sources.messages).toContainEqual({ tone: "problem", text: RULES_PARSE_FAILED });

    const bad = routes({ [ROUTES.rulesRead]: () => ({ ok: false, error: { kind: "bad-url" } }) });
    const failed = await readSources(bad.fetchFn, { repoUrl: "", rules: { mode: "url", url: "https://example.com/rules" } });
    expect(failed.sources.messages).toEqual([{ tone: "problem", text: describeRulesError({ kind: "bad-url" }) }]);
    expect(failed.session.documents).toEqual([]);
    expect(bad.calls.map((c) => c.route)).toEqual([ROUTES.rulesRead]);
  });

  it("asks the person to paste again when the pasted rules have no text", async () => {
    const { fetchFn, calls } = routes({});
    const out = await readSources(fetchFn, { repoUrl: "", rules: { mode: "paste", text: "## Only a heading" } });
    expect(out.sources.messages).toEqual([{ tone: "problem", text: COPY.rulesEmpty }]);
    expect(calls).toEqual([]);
  });

  it("builds no checklist when the model is not set up, and says why", async () => {
    const { fetchFn } = routes({
      [ROUTES.rulesParse]: () => ({ error: { code: "missing-credentials", message: "AWS credentials are not set" } }),
    });
    const out = await readSources(fetchFn, { repoUrl: "", rules: { mode: "paste", text: SAMPLE_RULES_TEXT } });
    expect(out.sources.checklist).toBe("failed");
    expect(out.sources.messages).toContainEqual({ tone: "problem", text: COPY.checklistNoCredentials });
    expect(out.session.documents.length).toBe(rulesDocuments.length);
  });

  it("keeps the repo link as a proposal when the pre-fill fails, and says so", async () => {
    const cases: [Handler, string][] = [
      [() => ({ error: { code: "model-unavailable", message: "m" } }), COPY.prefillModelFailed],
      [() => ({ error: { code: "missing-credentials", message: "m" } }), COPY.errorMissingCredentials],
      [(body) => ({ session: body["session"], couldNotRead: true, understood: false }), COPY.prefillModelFailed],
      [() => ({ session: "not a session", couldNotRead: false, understood: false }), COPY.prefillModelFailed],
    ];
    for (const [handler, message] of cases) {
      const { fetchFn } = routes({ [ROUTES.githubRead]: githubOk, [ROUTES.extract]: handler });
      const out = await readSources(fetchFn, { repoUrl: REPO_URL, rules: { mode: "paste", text: "" } });
      expect(out.sources.messages.at(-1)).toEqual({ tone: "problem", text: message });
      expect(out.session.fields["/repoUrl"]).toMatchObject({ status: "proposed", value: REPO_URL });
      expect(out.session.fields["/license"]).toEqual({ status: "empty" });
    }
  });

  it("says when the sources held no answers", async () => {
    const { fetchFn } = routes({
      [ROUTES.githubRead]: githubOk,
      [ROUTES.extract]: (body) => ({ session: body["session"], couldNotRead: false, understood: false }),
    });
    const out = await readSources(fetchFn, { repoUrl: REPO_URL, rules: { mode: "paste", text: "" } });
    expect(out.sources.messages.at(-1)).toEqual({ tone: "ok", text: COPY.prefillNothing });
  });

  it("does not pre-fill when the repo had no files to read", async () => {
    const { fetchFn, calls } = routes({ [ROUTES.githubRead]: () => ({ ok: true, value: { facts: FACTS, documents: [] } }) });
    await readSources(fetchFn, { repoUrl: REPO_URL, rules: { mode: "paste", text: "" } });
    expect(calls.map((c) => c.route)).toEqual([ROUTES.githubRead]);
  });

  it("never sends rules to the pre-fill as an answer source: the session carries them only as documents", async () => {
    const { fetchFn, calls } = routes({
      [ROUTES.githubRead]: githubOk,
      [ROUTES.rulesParse]: parseOk,
      [ROUTES.extract]: (body) => ({ session: body["session"], couldNotRead: false, understood: false }),
    });
    await readSources(fetchFn, input);
    const sent = resume(calls[2]?.body["session"] as string, schemaForRepo(REPO_URL));
    expect(Object.values(sent.fields).filter((s) => s.status === "confirmed" || s.status === "skipped")).toEqual([]);
  });
});

describe("describeRepoRead", () => {
  it("names what was found, never file text", () => {
    expect(describeRepoRead(REPO_READ)).toBe(
      "Read https://github.com/example/lantern-guide. Found a README, a license file, a manifest (package.json), 2 Kiro files.",
    );
  });

  it("says when files were cut or left out", () => {
    const facts: RepoFacts = { ...FACTS, truncated: ["README.md"] };
    expect(describeRepoRead({ facts, documents: DOCUMENTS })).toContain(" 1 file was cut short or left out because of size.");
    const many: RepoFacts = { ...FACTS, truncated: ["a", "b"] };
    expect(describeRepoRead({ facts: many, documents: DOCUMENTS })).toContain(" 2 files were cut short or left out because of size.");
  });

  it("says when there was nothing to find", () => {
    const { licenseFile: _license, manifest: _manifest, ...rest } = FACTS;
    const empty: RepoFacts = { ...rest, hasKiroDir: false, kiro: { specs: [], steering: [], hooks: [] } };
    expect(describeRepoRead({ facts: empty, documents: [] })).toBe(
      "Read https://github.com/example/lantern-guide. I found no README, license or Kiro files.",
    );
  });
});
