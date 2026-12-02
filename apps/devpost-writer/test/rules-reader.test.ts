import { describe, expect, it } from "vitest";
import { FakeProvider, type ModelProvider, type ToolRequest } from "@totophetbot/skeleton";
import {
  RECORD_REQUIREMENTS_TOOL,
  describeRulesError,
  htmlToText,
  parseRules,
  readRulesText,
  readRulesUrl,
  validateRequirements,
  type Result,
  type SourceError,
} from "../src/sources/index.js";
import { SAMPLE_RULES_TEXT, devpostSchema, recordedRequirementsInput } from "./helpers/rules-fixture.js";

const schema = devpostSchema();
const EM_DASH = "\u2014";

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`expected ok, got ${result.error.kind}`);
  return result.value;
}

function errorOf<T>(result: Result<T>): SourceError {
  if (result.ok) throw new Error("expected an error");
  return result.error;
}

const sampleDocuments = readRulesText(SAMPLE_RULES_TEXT).documents;

// ---------------------------------------------------------------- readRulesText

describe("readRulesText", () => {
  it("splits the sample rules on markdown headings and names each section", () => {
    expect(sampleDocuments.map((d) => d.name)).toEqual([
      "rules: Skeleton Hackathon 2026 Rules",
      "rules: Eligibility",
      "rules: Submission period",
      "rules: What to submit",
      "rules: Judging",
    ]);
  });

  it("keeps every line of the rules in some document", () => {
    const all = sampleDocuments.map((d) => d.text).join("\n");
    for (const line of SAMPLE_RULES_TEXT.split("\n")) {
      if (line.trim() !== "") expect(all).toContain(line.trim());
    }
  });

  it("uses the name `rules` when the text has no headings", () => {
    const read = readRulesText("Entries must be in English.\nA public repo is required.");
    expect(read.documents).toEqual([{ name: "rules", text: "Entries must be in English.\nA public repo is required." }]);
  });

  it("gives no documents for empty or blank input", () => {
    expect(readRulesText("").documents).toEqual([]);
    expect(readRulesText("  \n\n \t\n").documents).toEqual([]);
  });

  it("treats a short numbered line followed by plain text as a heading", () => {
    const read = readRulesText("1. Eligibility\nAnyone may enter.\n\n2. Submission\nYou must submit a repo.");
    expect(read.documents.map((d) => d.name)).toEqual(["rules: Eligibility", "rules: Submission"]);
    expect(read.documents[1]?.text).toContain("You must submit a repo.");
  });

  it("does not split a numbered list of rules", () => {
    const read = readRulesText("You must have:\n1. A public repo\n2. A license file\n3. A demo video");
    expect(read.documents.map((d) => d.name)).toEqual(["rules"]);
    expect(read.documents[0]?.text).toContain("3. A demo video");
  });

  it("does not take a numbered sentence as a heading", () => {
    const read = readRulesText("1. Entries must be in English.\nMore text.");
    expect(read.documents.map((d) => d.name)).toEqual(["rules"]);
  });

  it("keeps text before the first heading as `rules`", () => {
    const read = readRulesText("Intro text.\n## Eligibility\nAnyone may enter.");
    expect(read.documents.map((d) => d.name)).toEqual(["rules", "rules: Eligibility"]);
  });

  it("makes repeated heading names unique", () => {
    const read = readRulesText("## Notes\nfirst\n## Notes\nsecond");
    expect(read.documents.map((d) => d.name)).toEqual(["rules: Notes", "rules: Notes (2)"]);
  });

  it("merges a heading that has no text of its own into the next section", () => {
    const read = readRulesText("## Rules\n## Eligibility\nAnyone may enter.");
    expect(read.documents).toHaveLength(1);
    expect(read.documents[0]?.name).toBe("rules: Eligibility");
    expect(read.documents[0]?.text).toContain("## Rules");
  });

  it("reads Windows line endings", () => {
    const read = readRulesText("## Eligibility\r\nAnyone may enter.\r\n");
    expect(read.documents).toEqual([{ name: "rules: Eligibility", text: "## Eligibility\nAnyone may enter." }]);
  });
});

// ---------------------------------------------------------------- htmlToText

describe("htmlToText", () => {
  it("drops scripts, styles and the head, and turns headings into markdown", () => {
    const html =
      "<html><head><title>Rules</title><style>.x{color:red}</style></head><body><script>var secret = 1;</script>" +
      "<h2>Eligibility</h2><p>Anyone 18 &amp; older may enter.</p>" +
      "<h2><span>What to submit</span></h2><ul><li>A public code repository.</li><li>A video &lt; 3 minutes.</li></ul></body></html>";
    const text = htmlToText(html);
    expect(text).not.toContain("secret");
    expect(text).not.toContain("color:red");
    expect(text).not.toContain("Rules</title>");
    expect(text).toContain("## Eligibility");
    expect(text).toContain("Anyone 18 & older may enter.");
    expect(text).toContain("## What to submit");
    expect(text).toContain("- A public code repository.");
    expect(text).toContain("- A video < 3 minutes.");
  });

  it("decodes numeric entities and leaves unknown ones alone", () => {
    expect(htmlToText("<p>Caf&#233; &#x41; &unknown;</p>")).toBe("Caf\u00e9 A &unknown;");
  });

  it("keeps a plain less-than sign that is not a tag", () => {
    expect(htmlToText("<p>under 3 < 4 minutes</p>")).toBe("under 3 < 4 minutes");
  });
});

// ---------------------------------------------------------------- readRulesUrl

interface Page {
  status?: number;
  headers?: Record<string, string>;
  body?: string;
  throws?: boolean;
}

function pages(map: Record<string, Page>): { fetchFn: typeof fetch; calls: string[] } {
  const calls: string[] = [];
  const fetchFn = (async (input: Parameters<typeof fetch>[0]): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push(url);
    const page = Object.hasOwn(map, url) ? map[url] : undefined;
    if (!page) return new Response("page missing", { status: 500 });
    if (page.throws) throw new TypeError("fetch failed");
    return new Response(page.body ?? "", {
      status: page.status ?? 200,
      headers: page.headers ?? { "content-type": "text/html; charset=utf-8" },
    });
  }) as typeof fetch;
  return { fetchFn, calls };
}

const RULES_PAGE =
  "<html><body><h2>Eligibility</h2><p>Anyone may enter.</p><h2>What to submit</h2><p>A public code repository.</p></body></html>";
const RULES_URL = "https://kiroween.devpost.com/rules";

describe("readRulesUrl", () => {
  it("reads a Devpost rules page into documents", async () => {
    const { fetchFn, calls } = pages({ [RULES_URL]: { body: RULES_PAGE } });
    const read = unwrap(await readRulesUrl(RULES_URL, fetchFn));
    expect(calls).toEqual([RULES_URL]);
    expect(read.documents.map((d) => d.name)).toEqual(["rules: Eligibility", "rules: What to submit"]);
    expect(read.documents[1]?.text).toContain("A public code repository.");
  });

  it("accepts the main devpost.com host", async () => {
    const { fetchFn } = pages({ "https://devpost.com/software": { body: RULES_PAGE } });
    expect((await readRulesUrl("https://devpost.com/software", fetchFn)).ok).toBe(true);
  });

  it("reads a plain text page without treating it as HTML", async () => {
    const { fetchFn } = pages({
      [RULES_URL]: { headers: { "content-type": "text/plain" }, body: "## Eligibility\nAnyone may enter." },
    });
    const read = unwrap(await readRulesUrl(RULES_URL, fetchFn));
    expect(read.documents[0]?.text).toBe("## Eligibility\nAnyone may enter.");
  });

  const rejected = [
    "http://kiroween.devpost.com/rules",
    "https://example.com/rules",
    "https://devpost.com.evil.example/rules",
    "https://notdevpost.com/rules",
    "https://evil.example/?next=https://devpost.com",
    "https://user:pass@devpost.com/rules",
    "https://devpost.com:8443/rules",
    "https://127.0.0.1/rules",
    "ftp://devpost.com/rules",
    "not a url",
    "",
  ];

  it.each(rejected)("rejects %j as bad-url without fetching", async (input) => {
    const { fetchFn, calls } = pages({});
    expect(errorOf(await readRulesUrl(input, fetchFn))).toEqual({ kind: "bad-url" });
    expect(calls).toEqual([]);
  });

  it("follows a redirect that stays on devpost.com", async () => {
    const { fetchFn, calls } = pages({
      [RULES_URL]: { status: 302, headers: { location: "/rules/" } },
      "https://kiroween.devpost.com/rules/": { body: RULES_PAGE },
    });
    expect((await readRulesUrl(RULES_URL, fetchFn)).ok).toBe(true);
    expect(calls).toEqual([RULES_URL, "https://kiroween.devpost.com/rules/"]);
  });

  it("refuses a redirect to another host and does not fetch it", async () => {
    const { fetchFn, calls } = pages({
      [RULES_URL]: { status: 301, headers: { location: "https://evil.example/rules" } },
    });
    expect(errorOf(await readRulesUrl(RULES_URL, fetchFn))).toEqual({ kind: "bad-url" });
    expect(calls).toEqual([RULES_URL]);
  });

  it("gives up after too many redirects", async () => {
    const { fetchFn, calls } = pages({
      [RULES_URL]: { status: 302, headers: { location: "/a" } },
      "https://kiroween.devpost.com/a": { status: 302, headers: { location: "/b" } },
      "https://kiroween.devpost.com/b": { status: 302, headers: { location: "/c" } },
      "https://kiroween.devpost.com/c": { status: 302, headers: { location: "/d" } },
      "https://kiroween.devpost.com/d": { body: RULES_PAGE },
    });
    expect(errorOf(await readRulesUrl(RULES_URL, fetchFn))).toEqual({ kind: "network" });
    expect(calls).toHaveLength(4);
  });

  it("maps HTTP statuses to source errors", async () => {
    const cases: [number, SourceError][] = [
      [404, { kind: "not-found-or-private" }],
      [403, { kind: "not-found-or-private" }],
      [429, { kind: "rate-limited" }],
      [500, { kind: "network" }],
    ];
    for (const [status, expected] of cases) {
      const { fetchFn } = pages({ [RULES_URL]: { status, body: "nope" } });
      expect(errorOf(await readRulesUrl(RULES_URL, fetchFn))).toEqual(expected);
    }
  });

  it("maps a dropped connection to network", async () => {
    const { fetchFn } = pages({ [RULES_URL]: { throws: true } });
    expect(errorOf(await readRulesUrl(RULES_URL, fetchFn))).toEqual({ kind: "network" });
  });

  it("rejects content that is not text", async () => {
    const { fetchFn } = pages({ [RULES_URL]: { headers: { "content-type": "application/pdf" }, body: "%PDF" } });
    expect(errorOf(await readRulesUrl(RULES_URL, fetchFn))).toEqual({ kind: "network" });
  });

  it("fails when the page has no readable text", async () => {
    const { fetchFn } = pages({ [RULES_URL]: { body: "<html><body><script>render()</script></body></html>" } });
    expect(errorOf(await readRulesUrl(RULES_URL, fetchFn))).toEqual({ kind: "network" });
  });
});

describe("describeRulesError", () => {
  const kinds: SourceError[] = [
    { kind: "bad-url" },
    { kind: "not-found-or-private" },
    { kind: "rate-limited" },
    { kind: "network" },
  ];

  it.each(kinds)("asks the person to paste the rules for $kind, in plain words", (error) => {
    const message = describeRulesError(error);
    expect(message).toMatch(/paste the rules/i);
    expect(message).not.toContain(EM_DASH);
    expect(message).not.toContain("\u2013");
  });
});

// ---------------------------------------------------------------- validateRequirements

describe("validateRequirements", () => {
  const recorded = recordedRequirementsInput();

  it("keeps the verifiable requirements of the recorded reply and numbers them in order", () => {
    const requirements = validateRequirements(recorded, sampleDocuments, schema);
    expect(requirements?.map((r) => r.id)).toEqual(["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8", "r9"]);
    expect(requirements?.map((r) => r.check.type)).toEqual([
      "repoFact",
      "repoFact",
      "repoFact",
      "repoFact",
      "fieldNumber",
      "fieldPresent",
      "fieldDate",
      "manual",
      "manual",
    ]);
    expect(requirements?.[4]?.check).toEqual({ type: "fieldNumber", path: "/videoLengthSeconds", op: "lte", value: 180 });
    expect(requirements?.[6]?.check).toEqual({ type: "fieldDate", path: "/startDate", op: "onOrAfter", value: "2026-11-10" });
  });

  it("drops a requirement whose quote is not in the rules", () => {
    const requirements = validateRequirements(recorded, sampleDocuments, schema) ?? [];
    expect(requirements.some((r) => r.text.includes("four members"))).toBe(false);
  });

  it("turns a check on a field this app does not have into manual", () => {
    const requirements = validateRequirements(recorded, sampleDocuments, schema) ?? [];
    const slack = requirements.find((r) => r.text.includes("Slack"));
    expect(slack?.check).toEqual({ type: "manual" });
  });

  function one(entry: Record<string, unknown>) {
    return validateRequirements({ requirements: [entry] }, sampleDocuments, schema);
  }
  const base = {
    text: "Judges can try the project.",
    quote: "A URL where judges can try the working project.",
    document: "rules: What to submit",
  };

  it("accepts a quote that differs only in case and whitespace", () => {
    const result = one({ ...base, quote: "a  URL where\n JUDGES can try the working project.", check: { type: "manual" } });
    expect(result).toHaveLength(1);
  });

  it("drops a quote that is in another document than the one named", () => {
    expect(one({ ...base, document: "rules: Eligibility", check: { type: "manual" } })).toEqual([]);
  });

  it("drops a requirement that names an unknown document", () => {
    expect(one({ ...base, document: "README.md", check: { type: "manual" } })).toEqual([]);
  });

  it("drops entries with the wrong shape and keeps the rest", () => {
    const result = validateRequirements(
      { requirements: [null, "text", { text: 1 }, { ...base, check: { type: "manual" } }, { ...base, text: "   ", check: {} }] },
      sampleDocuments,
      schema,
    );
    expect(result?.map((r) => r.id)).toEqual(["r1"]);
  });

  const badChecks: [string, unknown][] = [
    ["a missing check", undefined],
    ["a check that is not an object", "repoFact"],
    ["an unknown check type", { type: "magic" }],
    ["an unknown repo fact", { type: "repoFact", fact: "hasMoat" }],
    ["a path that is not in the schema", { type: "fieldPresent", path: "/slackHandle" }],
    ["a container path", { type: "fieldPresent", path: "/toolUsage" }],
    ["a number check with a text value", { type: "fieldNumber", path: "/videoLengthSeconds", op: "lte", value: "180" }],
    ["a number check with a date operator", { type: "fieldNumber", path: "/videoLengthSeconds", op: "onOrAfter", value: 180 }],
    ["a number check with a value that is not finite", { type: "fieldNumber", path: "/videoLengthSeconds", op: "lte", value: null }],
    ["a date check with a date that does not exist", { type: "fieldDate", path: "/startDate", op: "onOrAfter", value: "2026-13-40" }],
    ["a date check with a date in words", { type: "fieldDate", path: "/startDate", op: "onOrAfter", value: "November 10, 2026" }],
    ["a date check with a number operator", { type: "fieldDate", path: "/startDate", op: "lte", value: "2026-11-10" }],
  ];

  it.each(badChecks)("replaces %s with manual", (_label, check) => {
    const result = one({ ...base, check });
    expect(result?.[0]?.check).toEqual({ type: "manual" });
  });

  it("replaces an em dash in the text with a comma", () => {
    const result = one({ ...base, text: `Must be public ${EM_DASH} always.`, check: { type: "manual" } });
    expect(result?.[0]?.text).toBe("Must be public, always.");
  });

  it("cuts a very long text", () => {
    const result = one({ ...base, text: "x".repeat(1000), check: { type: "manual" } });
    expect(result?.[0]?.text.length).toBeLessThanOrEqual(300);
  });

  it("caps the number of requirements", () => {
    const entries = Array.from({ length: 100 }, () => ({ ...base, check: { type: "manual" } }));
    const result = validateRequirements({ requirements: entries }, sampleDocuments, schema);
    expect(result).toHaveLength(60);
  });

  const wrongShapes: unknown[][] = [[null], [undefined], ["text"], [5], [[]], [{}], [{ requirements: "x" }], [{ requirements: {} }]];

  it.each(wrongShapes)("returns undefined for input of the wrong shape: %j", (input) => {
    expect(validateRequirements(input, sampleDocuments, schema)).toBeUndefined();
  });

  it("never produces an em dash in requirement text", () => {
    for (const r of validateRequirements(recorded, sampleDocuments, schema) ?? []) expect(r.text).not.toContain(EM_DASH);
  });
});

// ---------------------------------------------------------------- parseRules

describe("parseRules", () => {
  it("makes one tool call and returns validated requirements", async () => {
    const provider = new FakeProvider([{ toolInput: recordedRequirementsInput() }]);
    const result = await parseRules(provider, sampleDocuments, schema);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.requirements).toHaveLength(9);

    expect(provider.calls).toHaveLength(1);
    const call = provider.calls[0];
    expect(call?.kind).toBe("callTool");
    const request = call?.request as ToolRequest;
    expect(request.tool.name).toBe(RECORD_REQUIREMENTS_TOOL.name);
    expect(request.system).toContain("rules: What to submit");
    expect(request.system).toContain("A public code repository on GitHub.");
    expect(request.system).toContain("/videoLengthSeconds");
    expect(request.system).toContain("hasKiroDir");
    expect(request.system).not.toContain(EM_DASH);
    expect(request.temperature).toBe(0);
  });

  it("gives ok false when the model makes no tool call", async () => {
    const provider = new FakeProvider([{ fail: "no-tool-call" }]);
    expect(await parseRules(provider, sampleDocuments, schema)).toEqual({ ok: false });
  });

  it("gives ok false when the reply has the wrong shape", async () => {
    const provider = new FakeProvider([{ toolInput: { nope: 1 } }]);
    expect(await parseRules(provider, sampleDocuments, schema)).toEqual({ ok: false });
  });

  it("gives ok false when no requirement survives validation", async () => {
    const invented = {
      requirements: [{ text: "Invented.", quote: "This sentence is not in the rules.", document: "rules: Judging", check: { type: "manual" } }],
    };
    const provider = new FakeProvider([{ toolInput: invented }, { toolInput: { requirements: [] } }]);
    expect(await parseRules(provider, sampleDocuments, schema)).toEqual({ ok: false });
    expect(await parseRules(provider, sampleDocuments, schema)).toEqual({ ok: false });
  });

  it("gives ok false without calling the model when there are no documents", async () => {
    const provider = new FakeProvider([]);
    expect(await parseRules(provider, [], schema)).toEqual({ ok: false });
    expect(provider.calls).toHaveLength(0);
  });

  it("gives ok false when the provider throws", async () => {
    const provider: ModelProvider = {
      callTool: async () => {
        throw new Error("boom");
      },
      complete: async () => "",
    };
    expect(await parseRules(provider, sampleDocuments, schema)).toEqual({ ok: false });
  });
});
