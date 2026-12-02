import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  FakeProvider,
  buildSummary,
  createSession,
  requireApproved,
  resume,
  serialize,
  type FakeScriptEntry,
  type Session,
} from "@totophetbot/skeleton";
import { runInterview } from "../../../skeleton/src/cli/interview.js";
import { buildChecklist, evidenceExists, fieldsToAsk, type ChecklistItem } from "../src/checklist/index.js";
import { DEVPOST_SECTION_ORDER, toDevpostJson, toDevpostMarkdown, type StorySection } from "../src/export/index.js";
import { parseRepoUrl, parseRules, readRepo, readRulesText } from "../src/sources/index.js";
import { checkClaims, generateStory } from "../src/story/index.js";
import { devpostSchema } from "./helpers/rules-fixture.js";

// One whole run on this repository (Tot op het Bot) as the project being written up, with no
// network: GitHub answers come from recorded fixtures, the model is a scripted FakeProvider.
//
//   sources -> checklist -> interview -> approval -> story draft -> claim check -> export
//
// Set WRITE_SAMPLE=1 to rewrite samples/totophetbot.session.json from this run.

const samples = new URL("../samples/", import.meta.url);
const readSample = (name: string): string => readFileSync(new URL(name, samples), "utf8");
const readJson = <T>(name: string): T => JSON.parse(readSample(name)) as T;

const APPROVED_AT = "2026-12-01T12:00:00.000Z";
const REPO_URL = "https://github.com/totophetbot/tot-op-het-bot";
const API = "https://api.github.com";

// ---------------------------------------------------------------- recorded GitHub

interface Entry {
  name: string;
  sha?: string;
}

function recordedGithub(): { fetchFn: typeof fetch; calls: string[]; unmapped: string[] } {
  const repo = readJson<unknown>("fixtures/repo.json");
  const license = readJson<unknown>("fixtures/license.json");
  const root = readJson<Entry[]>("fixtures/contents-root.json");
  const tree = readJson<unknown>("fixtures/tree-kiro.json");
  const files = readJson<Record<string, string>>("fixtures/files.json");
  const kiroSha = root.find((e) => e.name === ".kiro")?.sha ?? "";

  const base = "/repos/totophetbot/tot-op-het-bot";
  const json = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200 });
  const calls: string[] = [];
  const unmapped: string[] = [];

  const fetchFn = (async (input: Parameters<typeof fetch>[0]): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push(url);
    const key = url.startsWith(API) ? url.slice(API.length) : url;
    if (key === base) return json(repo);
    if (key === `${base}/license`) return json(license);
    if (key === `${base}/contents`) return json(root);
    if (key === `${base}/git/trees/${kiroSha}?recursive=1`) return json(tree);
    if (key.startsWith(`${base}/contents/`)) {
      const path = key.slice(`${base}/contents/`.length).split("/").map(decodeURIComponent).join("/");
      const text = Object.hasOwn(files, path) ? files[path] : undefined;
      if (text !== undefined) return new Response(text, { status: 200 });
    }
    unmapped.push(key);
    return new Response("fixture missing", { status: 404 });
  }) as typeof fetch;

  return { fetchFn, calls, unmapped };
}

// ---------------------------------------------------------------- helpers

const count = (items: readonly ChecklistItem[], status: ChecklistItem["status"]): number =>
  items.filter((i) => i.status === status).length;

const byText = (items: readonly ChecklistItem[], part: string): ChecklistItem => {
  const found = items.find((i) => i.requirement.text.includes(part));
  if (!found) throw new Error(`no requirement mentions "${part}"`);
  return found;
};

/** Split a draft on its section labels. A label is a line that equals a heading of the export. */
function splitStory(text: string): StorySection[] {
  const byHeading = new Map(DEVPOST_SECTION_ORDER.map((s) => [s.heading, s.field]));
  const sections: StorySection[] = [];
  let current: { field: string; lines: string[] } | undefined;
  const close = (): void => {
    if (current) sections.push({ field: current.field, text: current.lines.join("\n").trim() });
  };
  for (const line of text.split("\n")) {
    const field = byHeading.get(line.trim());
    if (field !== undefined) {
      close();
      current = { field, lines: [] };
    } else {
      current?.lines.push(line);
    }
  }
  close();
  return sections;
}

// ---------------------------------------------------------------- the run

const schema = devpostSchema();
const script = readJson<(FakeScriptEntry & { reply?: string; step?: string; text?: string })[]>("totophetbot.script.json");
const replies = readSample("totophetbot.replies.txt").split("\n").filter((l) => l !== "");
const rulesText = readSample("fixtures/rules.txt");

const github = recordedGithub();
const parsedUrl = parseRepoUrl(REPO_URL);
if (!parsedUrl.ok) throw new Error("the sample repo URL should parse");
const read = await readRepo(parsedUrl.value, github.fetchFn);
if (!read.ok) throw new Error(`the recorded repo should read, got ${read.error.kind}: ${github.unmapped.join(", ")}`);
const { facts, documents: repoDocuments } = read.value;
const ruleDocuments = readRulesText(rulesText).documents;

const provider = new FakeProvider(script);
const parsed = await parseRules(provider, ruleDocuments, schema);
if (!parsed.ok) throw new Error("the recorded requirements should validate");
const requirements = parsed.requirements;

const sessionDocuments = [...repoDocuments, ...ruleDocuments];
const emptySession = createSession(schema, { language: "en", documents: sessionDocuments });
const checklistBefore = buildChecklist(requirements, emptySession, facts, schema);

const output: string[] = [];
const queue = [...replies];
const files = new Map<string, string>();
const interview = await runInterview({
  schema,
  provider,
  language: "en",
  documents: sessionDocuments,
  baseName: "devpost-writer",
  now: () => APPROVED_AT,
  io: {
    read: async () => queue.shift() ?? null,
    write: (text) => {
      output.push(text);
    },
  },
  saveFile: async (name, content) => {
    files.set(name, content);
    return name;
  },
});
if (interview.status !== "exported") throw new Error(`the interview should end approved, got ${interview.status}`);
const session: Session = interview.session;

const checklistAfter = buildChecklist(requirements, session, facts, schema);
const story = await generateStory(provider, session, schema);
const approvedSummary = buildSummary(session, schema);
if (!approvedSummary.ok) throw new Error("the approved session should summarize");
const summary = approvedSummary.summary;
const sources = [...repoDocuments, ...ruleDocuments];
const claims = checkClaims(story.text, summary.record, sources);

describe("devpost-writer sample: sources", () => {
  it("reads the recorded repo with no unmapped request and no network", () => {
    expect(github.unmapped).toEqual([]);
    expect(github.calls.every((url) => url.startsWith(`${API}/repos/totophetbot/tot-op-het-bot`))).toBe(true);
    expect(facts.isPublic).toBe(true);
    expect(facts.licenseFile?.spdxId).toBe("MIT");
    expect(facts.licenseFile?.osiApproved).toBe(true);
    expect(facts.hasKiroDir).toBe(true);
    expect(facts.kiro.specs.length).toBeGreaterThan(0);
    expect(facts.kiro.steering).toContain(".kiro/steering/tech.md");
    expect(facts.kiro.hooks.length).toBeGreaterThan(0);
    expect(facts.fileList).not.toContain(".git");
  });

  it("keeps secrets and settings out of the documents", () => {
    const names = sources.map((d) => d.name);
    expect(names.slice(0, 3)).toEqual(["README.md", "LICENSE", "package.json"]);
    expect(names.some((n) => n.startsWith(".env") || n.includes(".kiro/settings"))).toBe(false);
    // The script points at document indexes, so the order is part of the sample.
    expect(names[5]).toBe(".kiro/steering/tech.md");
  });

  it("splits the invented rules into sections", () => {
    expect(ruleDocuments.map((d) => d.name)).toContain("rules: What to hand in");
    expect(requirements).toHaveLength(11);
  });
});

describe("devpost-writer sample: checklist", () => {
  it("before the interview: repo facts are met, answers are unknown", () => {
    expect(byText(checklistBefore, "public GitHub").status).toBe("met");
    expect(byText(checklistBefore, "Open Source Initiative").status).toBe("met");
    expect(byText(checklistBefore, ".kiro folder at its root").status).toBe("met");
    expect(byText(checklistBefore, "specs").status).toBe("met");
    expect(byText(checklistBefore, "steering").status).toBe("met");
    expect(byText(checklistBefore, "Judges can try").status).toBe("unknown");
    expect(byText(checklistBefore, "at most 120 seconds").status).toBe("unknown");
    expect(byText(checklistBefore, "November 10").status).toBe("unknown");
    expect(count(checklistBefore, "missing")).toBe(0);
    expect(fieldsToAsk(checklistBefore, emptySession)).toEqual(["/startDate", "/demoUrl", "/videoLengthSeconds"]);
  });

  it("after approval: each state is the one the record earns", () => {
    expect(byText(checklistAfter, "Judges can try").status).toBe("met");
    expect(byText(checklistAfter, "November 10").status).toBe("met");
    // The video is 150 seconds and the rules allow 120, so code reports it as missing.
    const video = byText(checklistAfter, "at most 120 seconds");
    expect(video.status).toBe("missing");
    expect(video.reason).toBe("your answer is more than 120");
    // Two rules need a person's eyes. They stay unknown.
    const unknown = checklistAfter.filter((i) => i.status === "unknown");
    expect(unknown.map((i) => i.requirement.check.type)).toEqual(["manual", "manual"]);
    expect(count(checklistAfter, "met")).toBe(8);
    expect(count(checklistAfter, "missing")).toBe(1);
  });

  it("points every met item at evidence that exists", () => {
    for (const item of checklistAfter) expect(evidenceExists(item, session, facts)).toBe(true);
  });
});

describe("devpost-writer sample: interview and approval", () => {
  it("uses every scripted reply and every scripted model call", () => {
    expect(queue).toEqual([]);
    expect(provider.remaining).toBe(0);
    const scripted = script.filter((e) => e.reply !== undefined).map((e) => e.reply);
    expect(scripted).toEqual(replies.filter((r) => r !== "/done" && r !== "yes"));
  });

  it("ends approved with a content hash that matches the stored answers", () => {
    expect(session.step).toBe("approved");
    expect(session.approval).toEqual({ hash: summary.hash, at: APPROVED_AT });
    expect(summary.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(summary.skipped).toEqual(["/toolUsage/mcp", "/toolUsage/powers", "/videoUrl"]);
    expect(summary.record["projectName"]).toBe("Tot op het Bot");
    expect(summary.record["repoUrl"]).toBe(REPO_URL);
  });

  it("only confirmed values reach the record, and source values came from a document", () => {
    const license = session.fields["/license"];
    expect(license?.status).toBe("confirmed");
    if (license?.status === "confirmed") expect(sources[license.source.turn]?.name).toBe("LICENSE");
  });

  it("round-trips through the serializer", () => {
    expect(resume(serialize(session), schema)).toEqual(session);
  });

  it("matches the committed session file, or rewrites it with WRITE_SAMPLE=1", () => {
    const target = new URL("totophetbot.session.json", samples);
    if (process.env["WRITE_SAMPLE"] === "1") writeFileSync(target, `${serialize(session)}\n`);
    expect(existsSync(target)).toBe(true);
    expect(readSample("totophetbot.session.json").trim()).toBe(serialize(session));
    const loaded = resume(readSample("totophetbot.session.json"), schema);
    expect(loaded.step).toBe("approved");
    const { approval, summary } = requireApproved(loaded, schema);
    expect(approval.hash).toBe(summary.hash);
    expect(readSample("totophetbot.session.json")).not.toContain("\u2014");
  });
});

describe("devpost-writer sample: story, claim check and export", () => {
  it("flags the one invented number and nothing else", () => {
    expect(claims.ok).toBe(false);
    expect(claims.flags.map((f) => [f.kind, f.text])).toEqual([["number", "3,400"]]);
    expect(story.text.slice(claims.flags[0]?.location ?? 0)).toMatch(/^3,400 builders/);
    expect(story.recordHash).toBe(summary.hash);
  });

  it("passes once the person removes the flagged sentence", () => {
    const edited = story.text.replace(" More than 3,400 builders have already asked for this.", "");
    expect(edited).not.toBe(story.text);
    expect(checkClaims(edited, summary.record, sources).ok).toBe(true);
  });

  it("exports Markdown in Devpost section order, with the edited story", () => {
    const edited = story.text.replace(" More than 3,400 builders have already asked for this.", "");
    const markdown = toDevpostMarkdown(session, schema, splitStory(edited));

    const headings = [...markdown.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    const expected = DEVPOST_SECTION_ORDER.filter(
      (s) => s.field !== "projectName" && summary.record[s.field] !== undefined,
    ).map((s) => s.heading);
    expect(headings).toEqual(expected);
    expect(headings).toEqual([
      "Tagline",
      "Inspiration",
      "What it does",
      "How we built it",
      "Challenges we ran into",
      "Accomplishments that we're proud of",
      "What we learned",
      "What's next",
      "Built with",
      "Demo URL",
      "Video length in seconds",
      "Repository URL",
      "License",
      "Category",
      "Date work started",
      "How Kiro was used",
    ]);

    expect(markdown.startsWith("# Tot op het Bot\n")).toBe(true);
    expect(markdown).toContain("Every hackathon entry asks the same questions");
    expect(markdown).not.toContain("3,400");
    expect(markdown).toContain("Specs: One spec folder per feature");
    expect(markdown).toContain(`Content hash: \`${summary.hash}\``);
  });

  it("exports JSON with the same order and the approval hash", () => {
    const parsedJson = JSON.parse(toDevpostJson(session, schema)) as {
      hash: string;
      sections: { field: string }[];
    };
    expect(parsedJson.hash).toBe(summary.hash);
    const order = DEVPOST_SECTION_ORDER.map((s) => s.field);
    const indexes = parsedJson.sections.map((s) => order.indexOf(s.field));
    expect(indexes).toEqual([...indexes].sort((a, b) => a - b));
    expect(indexes.every((i) => i >= 0)).toBe(true);
  });

  it("also wrote the skeleton exports for the approved session", () => {
    expect([...files.keys()].sort()).toEqual([
      "devpost-writer-2026-12-01T12-00-00-000Z.json",
      "devpost-writer-2026-12-01T12-00-00-000Z.md",
    ]);
  });
});

describe("devpost-writer sample: copy rules", () => {
  it("has no em dash in the sample files, the story or the exports", () => {
    const dash = "\u2014";
    for (const name of ["totophetbot.script.json", "totophetbot.replies.txt", "fixtures/rules.txt"]) {
      expect(readSample(name).includes(dash), name).toBe(false);
    }
    expect(story.text.includes(dash)).toBe(false);
    expect(toDevpostMarkdown(session, schema).includes(dash)).toBe(false);
    expect(output.join("\n").includes(dash)).toBe(false);
  });
});
