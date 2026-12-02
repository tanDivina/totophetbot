import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { answer, createSession, propose, skip, type FieldState, type Session, type Source } from "@totophetbot/skeleton";
import {
  DATE_OPS,
  MANUAL_REASON,
  NUMBER_OPS,
  REPO_FACT_KEYS,
  buildChecklist,
  evidenceExists,
  fieldsToAsk,
  isIsoDate,
  type Check,
  type ChecklistItem,
  type Requirement,
} from "../src/checklist/index.js";
import { readRepo, readRulesText, validateRequirements, type RepoFacts, type RepoRef } from "../src/sources/index.js";
import { SAMPLE_RULES_TEXT, devpostSchema, recordedRequirementsInput } from "./helpers/rules-fixture.js";
import { fixtureFetch, loadFixture } from "./helpers/github-fixture.js";

const schema = devpostSchema();
const REF: RepoRef = { owner: "example", repo: "totophetbot", url: "https://github.com/example/totophetbot" };
const SRC: Source = { kind: "reply", turn: 0, quote: "said so" };

// Facts read from the recorded GitHub fixture: MIT license, .kiro with specs, steering and hooks.
const read = await readRepo(REF, fixtureFetch(loadFixture()).fetchFn);
if (!read.ok) throw new Error("the recorded repo fixture should read");
const FACTS: RepoFacts = read.value.facts;

const fresh = (): Session => createSession(schema, { language: "en" });

function withAnswers(answers: Record<string, unknown>): Session {
  let session = fresh();
  for (const [path, value] of Object.entries(answers)) session = answer(session, path, value, SRC);
  return session;
}

const req = (check: Check, id = "r1"): Requirement => ({ id, text: "A requirement.", quote: "quote", document: "rules", check });

function run(check: Check, session: Session, facts: RepoFacts | undefined): ChecklistItem {
  const item = buildChecklist([req(check)], session, facts, schema)[0];
  if (!item) throw new Error("no item");
  return item;
}

function without(facts: RepoFacts, key: keyof RepoFacts): RepoFacts {
  const copy: Partial<RepoFacts> = { ...facts };
  delete copy[key];
  return copy as RepoFacts;
}

// ---------------------------------------------------------------- table tests

describe("buildChecklist: repo facts", () => {
  const fact = (name: (typeof REPO_FACT_KEYS)[number]): Check => ({ type: "repoFact", fact: name });

  it("is met with evidence when the repo is public", () => {
    expect(run(fact("isPublic"), fresh(), FACTS)).toMatchObject({ status: "met", evidence: { kind: "repoFact", fact: "isPublic" } });
  });

  it("points a license file at the file the reader found, and is missing without one", () => {
    expect(run(fact("hasLicenseFile"), fresh(), FACTS)).toMatchObject({ status: "met", evidence: { kind: "repoFile", path: "LICENSE" } });
    const none = run(fact("hasLicenseFile"), fresh(), without(FACTS, "licenseFile"));
    expect(none).toMatchObject({ status: "missing", reason: "no license file in the repo" });
    expect(none.evidence).toBeUndefined();
  });

  it("is met for an OSI approved license and missing for one that is not", () => {
    expect(run(fact("licenseOsiApproved"), fresh(), FACTS)).toMatchObject({
      status: "met",
      evidence: { kind: "repoFact", fact: "licenseOsiApproved" },
    });
    const cc: RepoFacts = { ...FACTS, licenseFile: { path: "LICENSE", spdxId: "CC-BY-4.0", osiApproved: false } };
    expect(run(fact("licenseOsiApproved"), fresh(), cc).status).toBe("missing");
  });

  it("is unknown when the license is not recognized, and missing when there is none", () => {
    const custom: RepoFacts = { ...FACTS, licenseFile: { path: "LICENSE", spdxId: "Custom-1.0" } };
    expect(run(fact("licenseOsiApproved"), fresh(), custom).status).toBe("unknown");
    const unidentified: RepoFacts = { ...FACTS, licenseFile: { path: "LICENSE" } };
    expect(run(fact("licenseOsiApproved"), fresh(), unidentified).status).toBe("unknown");
    expect(run(fact("licenseOsiApproved"), fresh(), without(FACTS, "licenseFile")).status).toBe("missing");
  });

  it("points .kiro checks at files the reader found", () => {
    expect(run(fact("hasKiroDir"), fresh(), FACTS)).toMatchObject({ status: "met", evidence: { kind: "repoFile", path: ".kiro" } });
    expect(run(fact("hasSpecs"), fresh(), FACTS)).toMatchObject({
      status: "met",
      evidence: { kind: "repoFile", path: ".kiro/specs/devpost-writer/requirements.md" },
    });
    expect(run(fact("hasSteering"), fresh(), FACTS)).toMatchObject({
      status: "met",
      evidence: { kind: "repoFile", path: ".kiro/steering/product.md" },
    });
    expect(run(fact("hasHooks"), fresh(), FACTS)).toMatchObject({
      status: "met",
      evidence: { kind: "repoFile", path: ".kiro/hooks/lint-on-save.kiro.hook" },
    });
  });

  it("is missing when the repo has no .kiro folder", () => {
    const bare: RepoFacts = { ...FACTS, hasKiroDir: false, kiro: { specs: [], steering: [], hooks: [] } };
    for (const name of ["hasKiroDir", "hasSpecs", "hasSteering", "hasHooks"] as const) {
      const item = run(fact(name), fresh(), bare);
      expect(item.status).toBe("missing");
      expect(item.evidence).toBeUndefined();
    }
  });

  it("is unknown for every fact when the repo was not read", () => {
    for (const name of REPO_FACT_KEYS) {
      expect(run(fact(name), fresh(), undefined)).toMatchObject({ status: "unknown", reason: "the repo was not read" });
    }
  });
});

describe("buildChecklist: fieldPresent", () => {
  const check: Check = { type: "fieldPresent", path: "/demoUrl" };

  it("is met only for a confirmed value, and the evidence is that field", () => {
    const session = withAnswers({ "/demoUrl": "https://example.com/app" });
    expect(run(check, session, undefined)).toMatchObject({ status: "met", evidence: { kind: "field", path: "/demoUrl" } });
  });

  it("is unknown, never missing, when the field is empty", () => {
    expect(run(check, fresh(), undefined)).toMatchObject({ status: "unknown", reason: "not answered yet" });
  });

  it("does not count a proposed value", () => {
    const session = propose(fresh(), "/demoUrl", "https://example.com/app", SRC, "needs-confirmation");
    const item = run(check, session, undefined);
    expect(item.status).toBe("unknown");
    expect(item.reason).toBe("waiting for you to confirm this answer");
    expect(item.evidence).toBeUndefined();
  });

  it("is unknown for a skipped field", () => {
    expect(run(check, skip(fresh(), "/demoUrl"), undefined)).toMatchObject({ status: "unknown", reason: "you skipped this question" });
  });

  it("is unknown while two different answers conflict", () => {
    let session = answer(fresh(), "/demoUrl", "https://a.example", SRC);
    session = answer(session, "/demoUrl", "https://b.example", SRC);
    expect(session.fields["/demoUrl"]?.status).toBe("conflict");
    expect(run(check, session, undefined).status).toBe("unknown");
  });

  it("is unknown for a confirmed value with no content", () => {
    expect(run(check, withAnswers({ "/demoUrl": "  " }), undefined).status).toBe("unknown");
  });

  it("is unknown when the path is not a question of this schema", () => {
    expect(run({ type: "fieldPresent", path: "/nope" }, fresh(), undefined)).toMatchObject({
      status: "unknown",
      reason: "this app has no question for that rule",
    });
  });
});

describe("buildChecklist: fieldNumber", () => {
  const lte180: Check = { type: "fieldNumber", path: "/videoLengthSeconds", op: "lte", value: 180 };
  const gte60: Check = { type: "fieldNumber", path: "/videoLengthSeconds", op: "gte", value: 60 };

  it("compares a confirmed number, including the limit itself", () => {
    expect(run(lte180, withAnswers({ "/videoLengthSeconds": 160 }), undefined).status).toBe("met");
    expect(run(lte180, withAnswers({ "/videoLengthSeconds": 180 }), undefined).status).toBe("met");
    const over = run(lte180, withAnswers({ "/videoLengthSeconds": 181 }), undefined);
    expect(over).toMatchObject({ status: "missing", reason: "your answer is more than 180" });
    expect(over.evidence).toBeUndefined();
    expect(run(gte60, withAnswers({ "/videoLengthSeconds": 60 }), undefined).status).toBe("met");
    expect(run(gte60, withAnswers({ "/videoLengthSeconds": 59 }), undefined)).toMatchObject({
      status: "missing",
      reason: "your answer is less than 60",
    });
  });

  it("is unknown when there is no confirmed value", () => {
    expect(run(lte180, fresh(), undefined).status).toBe("unknown");
    const proposed = propose(fresh(), "/videoLengthSeconds", 120, SRC, "needs-confirmation");
    expect(run(lte180, proposed, undefined).status).toBe("unknown");
  });

  it("is unknown when the confirmed value is not a number", () => {
    expect(run(lte180, withAnswers({ "/videoLengthSeconds": "about two minutes" }), undefined)).toMatchObject({
      status: "unknown",
      reason: "the answer is not a number",
    });
  });
});

describe("buildChecklist: fieldDate", () => {
  const after: Check = { type: "fieldDate", path: "/startDate", op: "onOrAfter", value: "2026-11-10" };
  const before: Check = { type: "fieldDate", path: "/startDate", op: "onOrBefore", value: "2026-11-10" };

  it("compares year-month-day dates, including the limit itself", () => {
    expect(run(after, withAnswers({ "/startDate": "2026-11-10" }), undefined).status).toBe("met");
    expect(run(after, withAnswers({ "/startDate": "2026-12-01" }), undefined).status).toBe("met");
    expect(run(after, withAnswers({ "/startDate": "2026-11-09" }), undefined)).toMatchObject({
      status: "missing",
      reason: "your date is before 2026-11-10",
    });
    expect(run(before, withAnswers({ "/startDate": "2026-11-10" }), undefined).status).toBe("met");
    expect(run(before, withAnswers({ "/startDate": "2026-11-11" }), undefined).status).toBe("missing");
  });

  it("is unknown for a missing value or a value that is not a date", () => {
    expect(run(after, fresh(), undefined).status).toBe("unknown");
    expect(run(after, withAnswers({ "/startDate": "10 November" }), undefined).status).toBe("unknown");
    expect(run(after, withAnswers({ "/startDate": "2026-02-31" }), undefined).status).toBe("unknown");
  });
});

describe("buildChecklist: manual and shape", () => {
  it("is always unknown for a manual requirement, with the fixed text", () => {
    expect(run({ type: "manual" }, fresh(), FACTS)).toMatchObject({ status: "unknown", reason: MANUAL_REASON });
    expect(MANUAL_REASON).toBe("Check this one yourself");
  });

  it("returns one item per requirement, in order, without changing the requirement", () => {
    const requirements = [req({ type: "manual" }, "r1"), req({ type: "repoFact", fact: "isPublic" }, "r2")];
    const items = buildChecklist(requirements, fresh(), FACTS, schema);
    expect(items.map((i) => i.requirement)).toEqual(requirements);
  });

  it("recognizes real calendar dates only", () => {
    expect(isIsoDate("2026-11-10")).toBe(true);
    expect(isIsoDate("2024-02-29")).toBe(true);
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2026-13-01")).toBe(false);
    expect(isIsoDate("2026-1-1")).toBe(false);
    expect(isIsoDate(20261110)).toBe(false);
  });
});

// ---------------------------------------------------------------- the sample rules, end to end

describe("checklist from the recorded rules", () => {
  const documents = readRulesText(SAMPLE_RULES_TEXT).documents;
  const requirements = validateRequirements(recordedRequirementsInput(), documents, schema) ?? [];

  it("starts with the repo facts met and the video, demo and start date unknown", () => {
    const items = buildChecklist(requirements, fresh(), FACTS, schema);
    expect(items.map((i) => i.status)).toEqual([
      "met",
      "met",
      "met",
      "met",
      "unknown",
      "unknown",
      "unknown",
      "unknown",
      "unknown",
    ]);
    expect(fieldsToAsk(items, fresh())).toEqual(["/videoLengthSeconds", "/demoUrl", "/startDate"]);
  });

  it("becomes met after the person confirms the values, and missing when a value breaks the rule", () => {
    const good = withAnswers({
      "/videoLengthSeconds": 160,
      "/demoUrl": "https://example.com/app",
      "/startDate": "2026-11-10",
    });
    const items = buildChecklist(requirements, good, FACTS, schema);
    expect(items.map((i) => i.status)).toEqual(["met", "met", "met", "met", "met", "met", "met", "unknown", "unknown"]);
    expect(items[4]?.evidence).toEqual({ kind: "field", path: "/videoLengthSeconds" });
    expect(fieldsToAsk(items, good)).toEqual([]);

    const bad = withAnswers({ "/videoLengthSeconds": 200, "/startDate": "2026-11-01" });
    const badItems = buildChecklist(requirements, bad, FACTS, schema);
    expect(badItems[4]?.status).toBe("missing");
    expect(badItems[6]?.status).toBe("missing");
  });

  it("makes every repo rule unknown when the repo was not read", () => {
    const items = buildChecklist(requirements, fresh(), undefined, schema);
    expect(items.slice(0, 4).map((i) => i.status)).toEqual(["unknown", "unknown", "unknown", "unknown"]);
  });

  it("does not ask again about a skipped field, which stays unknown", () => {
    const session = skip(fresh(), "/videoLengthSeconds");
    const items = buildChecklist(requirements, session, FACTS, schema);
    expect(items[4]).toMatchObject({ status: "unknown", reason: "you skipped this question" });
    expect(fieldsToAsk(items, session)).toEqual(["/demoUrl", "/startDate"]);
  });

  it("does not ask for a field that has a proposed value, since the person is asked to confirm it", () => {
    const session = propose(fresh(), "/demoUrl", "https://example.com/app", SRC, "needs-confirmation");
    const items = buildChecklist(requirements, session, FACTS, schema);
    expect(items[5]?.status).toBe("unknown");
    expect(fieldsToAsk(items, session)).toEqual(["/videoLengthSeconds", "/startDate"]);
  });
});

// ---------------------------------------------------------------- property tests

const PATHS = [
  "/demoUrl",
  "/videoUrl",
  "/videoLengthSeconds",
  "/startDate",
  "/license",
  "/projectName",
  "/toolUsage/specs",
  "/nope", // not in the schema
] as const;
const DATES = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-12-04"] as const;
const LIMITS = [60, 180, 300] as const;

const valueArb: fc.Arbitrary<unknown> = fc.oneof(
  { weight: 4, arbitrary: fc.integer({ min: 0, max: 400 }) },
  { weight: 4, arbitrary: fc.constantFrom(...DATES) },
  { weight: 2, arbitrary: fc.string() },
  { weight: 1, arbitrary: fc.constantFrom("", "   ", "not a date") },
  { weight: 1, arbitrary: fc.constant(null) },
  { weight: 1, arbitrary: fc.boolean() },
  { weight: 1, arbitrary: fc.array(fc.string(), { maxLength: 2 }) },
);

const stateArb: fc.Arbitrary<FieldState> = fc.oneof(
  fc.constant<FieldState>({ status: "empty" }),
  fc.constant<FieldState>({ status: "skipped" }),
  valueArb.map((value): FieldState => ({ status: "proposed", value, source: SRC, reason: "needs-confirmation" })),
  valueArb.map((value): FieldState => ({ status: "confirmed", value, source: SRC })),
  valueArb.map((value): FieldState => ({ status: "confirmed", value, source: SRC })),
  fc
    .tuple(valueArb, valueArb)
    .map(([a, b]): FieldState => ({ status: "conflict", kept: { value: a, source: SRC }, incoming: { value: b, source: SRC } })),
);

const BASE = fresh();
const sessionArb: fc.Arbitrary<Session> = fc
  .record({
    "/demoUrl": stateArb,
    "/videoUrl": stateArb,
    "/videoLengthSeconds": stateArb,
    "/startDate": stateArb,
    "/license": stateArb,
    "/projectName": stateArb,
    "/toolUsage/specs": stateArb,
  })
  .map((states): Session => ({ ...BASE, fields: { ...BASE.fields, ...states } }));

const LICENSES: (NonNullable<RepoFacts["licenseFile"]> | undefined)[] = [
  undefined,
  { path: "LICENSE" },
  { path: "LICENSE", spdxId: "MIT", osiApproved: true },
  { path: "LICENSE.md", spdxId: "CC-BY-4.0", osiApproved: false },
  { path: "LICENSE", spdxId: "Custom-1.0" },
];

const kiroFiles = (dir: string) =>
  fc
    .subarray([`.kiro/${dir}/a.md`, `.kiro/${dir}/b.md`], { minLength: 0, maxLength: 2 });

const factsArb: fc.Arbitrary<RepoFacts | undefined> = fc.option(
  fc
    .record({
      hasKiroDir: fc.boolean(),
      specs: kiroFiles("specs"),
      steering: kiroFiles("steering"),
      hooks: kiroFiles("hooks"),
      license: fc.constantFrom(...LICENSES),
    })
    .map(
      ({ hasKiroDir, specs, steering, hooks, license }): RepoFacts => ({
        ref: REF,
        isPublic: true,
        defaultBranch: "main",
        createdAt: "2026-11-10T19:42:11Z",
        fileList: [],
        ...(license ? { licenseFile: license } : {}),
        hasKiroDir,
        kiro: { specs, steering, hooks },
        truncated: [],
      }),
    ),
  { nil: undefined },
);

const pathArb = fc.constantFrom(...PATHS);
const checkArb: fc.Arbitrary<Check> = fc.oneof(
  fc.constantFrom(...REPO_FACT_KEYS).map((fact): Check => ({ type: "repoFact", fact })),
  pathArb.map((path): Check => ({ type: "fieldPresent", path })),
  fc
    .tuple(pathArb, fc.constantFrom(...NUMBER_OPS), fc.constantFrom(...LIMITS))
    .map(([path, op, value]): Check => ({ type: "fieldNumber", path, op, value })),
  fc
    .tuple(pathArb, fc.constantFrom(...DATE_OPS), fc.constantFrom(...DATES))
    .map(([path, op, value]): Check => ({ type: "fieldDate", path, op, value })),
  fc.constant<Check>({ type: "manual" }),
);

const requirementsArb: fc.Arbitrary<Requirement[]> = fc
  .array(checkArb, { minLength: 1, maxLength: 10 })
  .map((checks) => checks.map((check, i) => req(check, `r${i + 1}`)));

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

/**
 * An oracle written without `evidenceExists`: does the evidence of a met item point at a
 * confirmed field of the record, or at something the repo reader found?
 */
function backedBySources(item: ChecklistItem, session: Session, facts: RepoFacts | undefined): boolean {
  const evidence = item.evidence;
  if (!evidence) return false;
  const check = item.requirement.check;

  if (evidence.kind === "field") {
    if (check.type === "repoFact" || check.type === "manual") return false;
    return evidence.path === check.path && session.fields[evidence.path]?.status === "confirmed";
  }
  if (!facts || check.type !== "repoFact") return false;
  if (evidence.kind === "repoFile") {
    const found = [
      facts.licenseFile?.path,
      facts.hasKiroDir ? ".kiro" : undefined,
      ...facts.kiro.specs,
      ...facts.kiro.steering,
      ...facts.kiro.hooks,
    ];
    return found.includes(evidence.path);
  }
  if (evidence.fact !== check.fact) return false;
  if (evidence.fact === "isPublic") return facts.isPublic === true;
  if (evidence.fact === "licenseOsiApproved") return facts.licenseFile?.osiApproved === true;
  return false;
}

const RUNS = { numRuns: 300 };

describe("property: a requirement is met only if its evidence exists in the record or sources", () => {
  it("every met item has evidence backed by a confirmed field or a repo fact; every other item has none", () => {
    fc.assert(
      fc.property(requirementsArb, sessionArb, factsArb, (requirements, session, facts) => {
        for (const item of buildChecklist(requirements, session, facts, schema)) {
          if (item.status === "met") {
            expect(backedBySources(item, session, facts)).toBe(true);
          } else {
            expect(item.evidence).toBeUndefined();
          }
          expect(evidenceExists(item, session, facts)).toBe(true);
        }
      }),
      RUNS,
    );
  });

  it("a proposed, skipped, empty or conflicting value is never evidence", () => {
    fc.assert(
      fc.property(requirementsArb, sessionArb, factsArb, (requirements, session, facts) => {
        const notConfirmed = Object.entries(session.fields)
          .filter(([, state]) => state.status !== "confirmed")
          .map(([path]) => path);
        for (const item of buildChecklist(requirements, session, facts, schema)) {
          const check = item.requirement.check;
          if (check.type === "repoFact" || check.type === "manual") continue;
          if (notConfirmed.includes(check.path)) expect(item.status).toBe("unknown");
        }
      }),
      RUNS,
    );
  });

  it("turning confirmed values into proposed ones never leaves a field rule met", () => {
    fc.assert(
      fc.property(requirementsArb, sessionArb, factsArb, (requirements, session, facts) => {
        const fields: Session["fields"] = {};
        for (const [path, state] of Object.entries(session.fields)) {
          fields[path] =
            state.status === "confirmed"
              ? { status: "proposed", value: state.value, source: state.source, reason: "needs-confirmation" }
              : state;
        }
        const items = buildChecklist(requirements, { ...session, fields }, facts, schema);
        for (const item of items) {
          if (item.requirement.check.type.startsWith("field")) expect(item.status).not.toBe("met");
        }
      }),
      RUNS,
    );
  });

  it("without repo facts no repo rule is met or missing", () => {
    fc.assert(
      fc.property(requirementsArb, sessionArb, (requirements, session) => {
        for (const item of buildChecklist(requirements, session, undefined, schema)) {
          if (item.requirement.check.type === "repoFact") expect(item.status).toBe("unknown");
        }
      }),
      RUNS,
    );
  });

  it("a manual rule is never met or missing, and a presence rule is never missing", () => {
    fc.assert(
      fc.property(requirementsArb, sessionArb, factsArb, (requirements, session, facts) => {
        for (const item of buildChecklist(requirements, session, facts, schema)) {
          const type = item.requirement.check.type;
          if (type === "manual") expect(item.status).toBe("unknown");
          if (type === "fieldPresent") expect(item.status).not.toBe("missing");
        }
      }),
      RUNS,
    );
  });

  it("evidence stops existing when its field is no longer confirmed or the facts are gone", () => {
    fc.assert(
      fc.property(requirementsArb, sessionArb, factsArb, (requirements, session, facts) => {
        for (const item of buildChecklist(requirements, session, facts, schema)) {
          const evidence = item.evidence;
          if (item.status !== "met" || !evidence) continue;
          if (evidence.kind === "field") {
            const tampered: Session = {
              ...session,
              fields: {
                ...session.fields,
                [evidence.path]: { status: "proposed", value: "x", source: SRC, reason: "needs-confirmation" },
              },
            };
            expect(evidenceExists(item, tampered, facts)).toBe(false);
          } else {
            expect(evidenceExists(item, session, undefined)).toBe(false);
          }
        }
      }),
      RUNS,
    );
  });

  it("evidence that points at a different field than the rule is rejected", () => {
    fc.assert(
      fc.property(requirementsArb, sessionArb, factsArb, (requirements, session, facts) => {
        for (const item of buildChecklist(requirements, session, facts, schema)) {
          if (item.status !== "met" || item.evidence?.kind !== "field") continue;
          const other: ChecklistItem = { ...item, evidence: { kind: "field", path: `${item.evidence.path}/other` } };
          expect(evidenceExists(other, session, facts)).toBe(false);
        }
      }),
      RUNS,
    );
  });

  it("a met number or date rule holds for the confirmed value", () => {
    fc.assert(
      fc.property(requirementsArb, sessionArb, factsArb, (requirements, session, facts) => {
        for (const item of buildChecklist(requirements, session, facts, schema)) {
          if (item.status !== "met") continue;
          const check = item.requirement.check;
          if (check.type !== "fieldNumber" && check.type !== "fieldDate") continue;
          const state = session.fields[check.path];
          if (state?.status !== "confirmed") throw new Error("a met field rule needs a confirmed value");
          if (check.type === "fieldNumber") {
            expect(typeof state.value).toBe("number");
            const n = state.value as number;
            expect(check.op === "lte" ? n <= check.value : n >= check.value).toBe(true);
          } else {
            expect(isIsoDate(state.value)).toBe(true);
            const d = state.value as string;
            expect(check.op === "onOrAfter" ? d >= check.value : d <= check.value).toBe(true);
          }
        }
      }),
      RUNS,
    );
  });

  it("is pure: same input gives the same checklist and frozen inputs are not touched", () => {
    fc.assert(
      fc.property(requirementsArb, sessionArb, factsArb, (requirements, session, facts) => {
        deepFreeze(requirements);
        deepFreeze(session);
        if (facts) deepFreeze(facts);
        const first = buildChecklist(requirements, session, facts, schema);
        const second = buildChecklist(requirements, session, facts, schema);
        expect(second).toEqual(first);
        expect(first.map((i) => i.requirement.id)).toEqual(requirements.map((r) => r.id));
      }),
      RUNS,
    );
  });

  it("only an unknown item with an empty field is asked about, once", () => {
    fc.assert(
      fc.property(requirementsArb, sessionArb, factsArb, (requirements, session, facts) => {
        const items = buildChecklist(requirements, session, facts, schema);
        const asked = fieldsToAsk(items, session);
        expect(new Set(asked).size).toBe(asked.length);
        for (const path of asked) {
          expect(session.fields[path]?.status).toBe("empty");
          const owner = items.find((i) => {
            const check = i.requirement.check;
            return (check.type !== "repoFact" && check.type !== "manual" && check.path === path);
          });
          expect(owner?.status).toBe("unknown");
        }
      }),
      RUNS,
    );
  });
});
