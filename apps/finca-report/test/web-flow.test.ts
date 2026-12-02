import { readFileSync } from "node:fs";
import {
  addItem,
  change,
  checkRecord,
  createSession,
  loadSchema,
  type FieldPath,
  type Session,
  type Source,
} from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import {
  EMPTY_FLOW,
  arrayKey,
  declineArray,
  forceField,
  normalizeFlow,
  parentOf,
  resolvePrompt,
  settleAsked,
  topicOf,
  type Flow,
  type Prompt,
} from "../src/web/flow.js";

// The order of the interview after the required answers, with a fictional farm.

const raw = JSON.parse(readFileSync(new URL("../schema.json", import.meta.url), "utf8")) as Record<string, unknown>;
const schema = loadSchema(raw);

const SOURCE: Source = { kind: "reply", turn: 0, quote: "test reply" };

const REQUIRED: Record<FieldPath, unknown> = {
  "/reportDate": "2026-03-14",
  "/plots/0/name": "lote alto",
  "/plots/0/work": ["pruning"],
  "/weather/summary": "sunny",
  "/workers/0/name": "Juan",
  "/workers/0/hours": 8,
};

function sessionWith(values: Record<FieldPath, unknown>, language = "es"): Session {
  let session = createSession(schema, { language });
  for (const [path, value] of Object.entries(values)) session = change(session, path, value, SOURCE);
  return checkRecord(session, schema);
}

/** Answer every shown group with "nothing to add" and every "another one?" with no. Records each step. */
function walk(session: Session, flow: Flow = EMPTY_FLOW): { steps: string[]; last: Prompt } {
  const steps: string[] = [];
  let current = flow;
  for (let guard = 0; guard < 40; guard++) {
    const prompt = resolvePrompt(session, schema, current);
    if (prompt.kind === "optional") {
      steps.push(`optional:${parentOf(prompt.group[0] ?? "")}`);
      current = settleAsked(current, prompt.group);
    } else if (prompt.kind === "another") {
      steps.push(`another:${prompt.topic}`);
      current = declineArray(current, prompt.key);
    } else {
      return { steps, last: prompt };
    }
  }
  throw new Error("the interview did not reach the review");
}

describe("resolvePrompt before the required answers", () => {
  it("asks the planner's questions first, three at most", () => {
    const prompt = resolvePrompt(createSession(schema, { language: "es" }), schema, EMPTY_FLOW);
    expect(prompt.kind).toBe("ask");
    if (prompt.kind !== "ask") return;
    expect(prompt.questions.map((q) => q.path)).toEqual(["/reportDate", "/plots/0/name", "/plots/0/work"]);
  });

  it("asks in the session language", () => {
    const es = resolvePrompt(createSession(schema, { language: "es" }), schema, EMPTY_FLOW);
    const en = resolvePrompt(createSession(schema, { language: "en" }), schema, EMPTY_FLOW);
    if (es.kind !== "ask" || en.kind !== "ask") throw new Error("expected questions");
    expect(es.questions[0]?.text).toContain("día");
    expect(en.questions[0]?.text).toContain("day");
  });
});

describe("resolvePrompt after the required answers", () => {
  it("goes plot by plot: notes, harvest, then another plot, another worker, pests, inputs, the rest", () => {
    const { steps, last } = walk(sessionWith(REQUIRED));
    expect(steps).toEqual([
      "optional:/plots/0",
      "optional:/plots/0/harvest/0",
      "another:plot",
      "another:worker",
      "optional:/pests/0",
      "optional:/inputs/0",
      "optional:/weather",
      "optional:",
    ]);
    expect(last.kind).toBe("review");
  });

  it("asks one batch of at most three per turn and lists the whole item as the group", () => {
    let flow = EMPTY_FLOW;
    flow = settleAsked(flow, ["/plots/0/workNotes"]);
    flow = settleAsked(flow, ["/plots/0/harvest/0/crop", "/plots/0/harvest/0/amount", "/plots/0/harvest/0/unit"]);
    flow = declineArray(declineArray(flow, "/plots:1"), "/workers:1");
    const prompt = resolvePrompt(sessionWith(REQUIRED), schema, flow);
    expect(prompt.kind).toBe("optional");
    if (prompt.kind !== "optional") return;
    expect(prompt.questions.length).toBe(3);
    expect(prompt.group.length).toBe(5);
    expect(prompt.group.every((p) => p.startsWith("/pests/0/"))).toBe(true);
  });

  it("asks about another plot, and the new plot's required answers come back from the planner", () => {
    const session = sessionWith(REQUIRED);
    const added = checkRecord(addItem(session, schema, "/plots"), schema);
    const prompt = resolvePrompt(added, schema, EMPTY_FLOW);
    expect(prompt.kind).toBe("ask");
    if (prompt.kind !== "ask") return;
    expect(prompt.questions.map((q) => q.path)).toEqual(["/plots/1/name", "/plots/1/work"]);
    expect(prompt.questions[0]?.text.startsWith("Lote 2")).toBe(true);
  });

  it("offers another harvest in a plot only after something was harvested there", () => {
    const harvested = sessionWith({
      ...REQUIRED,
      "/plots/0/harvest/0/crop": "cacao",
      "/plots/0/harvest/0/amount": 40,
      "/plots/0/harvest/0/unit": "kg",
    });
    const prompt = resolvePrompt(harvested, schema, settleAsked(EMPTY_FLOW, ["/plots/0/workNotes"]));
    expect(prompt).toMatchObject({ kind: "another", topic: "harvest", plotName: "lote alto" });

    // Nothing harvested: no question about another harvest, the interview moves on to the next plot question.
    const none = walk(sessionWith(REQUIRED)).steps;
    expect(none).not.toContain("another:harvest");
  });

  it("asks a field again when the person chose to change it", () => {
    const prompt = resolvePrompt(sessionWith(REQUIRED), schema, forceField(EMPTY_FLOW, "/plots/0/workNotes"));
    expect(prompt.kind).toBe("ask");
    if (prompt.kind !== "ask") return;
    expect(prompt.questions.map((q) => q.path)).toEqual(["/plots/0/workNotes"]);
  });

  it("asks 'another one?' again after an item was added, because the key holds the item count", () => {
    const session = sessionWith(REQUIRED);
    const added = checkRecord(addItem(session, schema, "/plots"), schema);
    expect(arrayKey(session, "/plots")).toBe("/plots:1");
    expect(arrayKey(added, "/plots")).toBe("/plots:2");
    const declined = declineArray(EMPTY_FLOW, arrayKey(session, "/plots"));
    expect(declined.declined).not.toContain(arrayKey(added, "/plots"));
  });

  it("reaches the review with the rows of the summary", () => {
    const { last } = walk(sessionWith(REQUIRED));
    if (last.kind !== "review") throw new Error("expected the review");
    const paths = last.summary.rows.map((row) => row.path);
    expect(paths).toContain("/reportDate");
    expect(paths).toContain("/plots/0/name");
    expect(paths).toContain("/workers/0/hours");
  });
});

describe("flow bookkeeping", () => {
  it("reads a saved flow defensively", () => {
    expect(normalizeFlow(undefined)).toEqual(EMPTY_FLOW);
    expect(normalizeFlow("text")).toEqual(EMPTY_FLOW);
    expect(normalizeFlow({ optionalAsked: [1], declined: "x", forced: null })).toEqual(EMPTY_FLOW);
    expect(normalizeFlow({ optionalAsked: ["/b", "/a", "/a"], declined: ["/plots:1"], forced: [] })).toEqual({
      optionalAsked: ["/a", "/b"],
      declined: ["/plots:1"],
      forced: [],
    });
  });

  it("settling a path takes it off the forced list", () => {
    const forced = forceField(EMPTY_FLOW, "/plots/0/workNotes");
    expect(forced.forced).toEqual(["/plots/0/workNotes"]);
    expect(settleAsked(forced, ["/plots/0/workNotes"]).forced).toEqual([]);
  });

  it("names the topic of an array of the report", () => {
    expect(topicOf("/plots")).toBe("plot");
    expect(topicOf("/plots/0/harvest")).toBe("harvest");
    expect(topicOf("/plots/3/harvest")).toBe("harvest");
    expect(topicOf("/workers")).toBe("worker");
    expect(topicOf("/pests")).toBe("pest");
    expect(topicOf("/inputs")).toBe("input");
    expect(topicOf("/problems")).toBeUndefined();
  });
});
