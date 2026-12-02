import { describe, expect, it } from "vitest";
import type { Session } from "@totophetbot/skeleton";
import { buildChecklist, type Requirement } from "../src/checklist/index.js";
import { FILE_NAMES, buildExports, checklistMarkdown } from "../src/web/exports.js";
import { devpostSchema } from "../src/web/schema.js";
import type { DraftState } from "../src/web/sources.js";
import { FACTS, SOURCE, VALUES, approvedSession, checkedSession } from "./helpers/web.js";

const schema = devpostSchema;

const req = (id: string, text: string, check: Requirement["check"]): Requirement => ({
  id,
  text,
  quote: text,
  document: "rules",
  check,
});

const REQUIREMENTS: Requirement[] = [
  req("r1", "The repo is public.", { type: "repoFact", fact: "isPublic" }),
  req("r2", "The repo has a | license file.", { type: "repoFact", fact: "hasLicenseFile" }),
  req("r3", "The demo video is under 3 minutes.", { type: "fieldNumber", path: "/videoLengthSeconds", op: "lte", value: 180 }),
  req("r4", "Entries are in English.", { type: "manual" }),
  req("r5", "Judges can try it.", { type: "fieldPresent", path: "/demoUrl" }),
];

const EXTRA = { "/demoUrl": "https://lantern.example.com", "/videoLengthSeconds": 200 };

const CLEAN_DRAFT =
  "Inspiration\nWe got lost on a trail after dark and found the idea\n\nWhat it does\nShows safe trails at night, even offline";

function draftFor(session: Session, text: string, acknowledged: string[] = []): DraftState {
  return { text, recordHash: session.approval?.hash ?? "", acknowledged, edited: false };
}

describe("checklistMarkdown", () => {
  it("writes a table of status, requirement and evidence or reason, built by code", () => {
    const session = approvedSession(schema, EXTRA);
    const items = buildChecklist(REQUIREMENTS, session, FACTS, schema);
    const lines = checklistMarkdown(items, session, schema).split("\n");
    expect(lines[0]).toBe("# Rules checklist");
    expect(lines).toContain("3 met, 1 missing, 1 unknown.");
    expect(lines).toContain("| Status | Requirement | Evidence or reason |");
    expect(lines).toContain("| Met | The repo is public. | The repo is public. |");
    expect(lines).toContain("| Met | The repo has a \\| license file. | File in your repo: LICENSE. |");
    expect(lines).toContain("| Missing | The demo video is under 3 minutes. | Your answer is more than 180. |");
    expect(lines).toContain("| Unknown | Entries are in English. | Check this one yourself. |");
    expect(lines).toContain("| Met | Judges can try it. | Your confirmed answer for Demo URL. |");
  });

  it("says unknown, with the reason, when the repo was not read", () => {
    const session = approvedSession(schema, EXTRA);
    const items = buildChecklist(REQUIREMENTS.slice(0, 1), session, undefined, schema);
    expect(checklistMarkdown(items, session, schema)).toContain("| Unknown | The repo is public. | The repo was not read. |");
  });
});

describe("buildExports", () => {
  it("builds the Markdown in Devpost order and the record as JSON from an approved session", () => {
    const session = approvedSession();
    const bundle = buildExports({ session, schema, draft: null, checklist: [] });
    if (!bundle.ok) throw new Error(`expected exports, got ${bundle.code}`);

    expect(bundle.markdown?.fileName).toBe(FILE_NAMES.markdown);
    const md = bundle.markdown?.content ?? "";
    expect(md.startsWith("# Lantern Guide\n")).toBe(true);
    const positions = ["Tagline", "Inspiration", "What it does", "How we built it", "Built with"].map((h) => md.indexOf(`## ${h}`));
    expect(positions.every((p) => p > -1)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(md).not.toContain("\u2014");

    expect(bundle.json.fileName).toBe(FILE_NAMES.json);
    expect(JSON.parse(bundle.json.content)).toEqual(
      Object.fromEntries(Object.entries(VALUES).map(([path, value]) => [path.slice(1), value])),
    );
    expect(bundle.checklist).toBeNull();
    expect(bundle.flagsLeft).toBe(0);
    expect(bundle.draftSections).toBe(0);
  });

  it("adds the checklist file when there is a checklist", () => {
    const session = approvedSession(schema, EXTRA);
    const checklist = buildChecklist(REQUIREMENTS, session, FACTS, schema);
    const bundle = buildExports({ session, schema, draft: null, checklist });
    if (!bundle.ok) throw new Error("expected exports");
    expect(bundle.checklist?.fileName).toBe(FILE_NAMES.checklist);
    expect(bundle.checklist?.content).toBe(checklistMarkdown(checklist, session, schema));
  });

  it("uses the draft text for the sections it covers, and the confirmed answers for the rest", () => {
    const session = approvedSession();
    const bundle = buildExports({ session, schema, draft: draftFor(session, CLEAN_DRAFT), checklist: [] });
    if (!bundle.ok) throw new Error("expected exports");
    const md = bundle.markdown?.content ?? "";
    expect(md).toContain("We got lost on a trail after dark and found the idea");
    expect(md).toContain("Shows safe trails at night, even offline");
    // A section the draft does not cover keeps the confirmed answer.
    expect(md).toContain("Keeping the maps small");
    expect(bundle.draftSections).toBe(2);
    expect(bundle.flagsLeft).toBe(0);
  });

  it("holds the Markdown back while the draft has a flag the person has not looked at", () => {
    const session = approvedSession();
    const flagged = "Inspiration\nWe got lost 42 times on a trail";
    const held = buildExports({ session, schema, draft: draftFor(session, flagged), checklist: [] });
    if (!held.ok) throw new Error("expected exports");
    expect(held.markdown).toBeNull();
    expect(held.flagsLeft).toBe(1);
    // The record and the checklist do not contain the draft, so they stay available.
    expect(JSON.parse(held.json.content)).toHaveProperty("projectName", "Lantern Guide");

    const kept = buildExports({ session, schema, draft: draftFor(session, flagged, ["number:42"]), checklist: [] });
    if (!kept.ok) throw new Error("expected exports");
    expect(kept.flagsLeft).toBe(0);
    expect(kept.markdown?.content).toContain("We got lost 42 times on a trail");
  });

  it("checks the claims again on the text it is given, so an edit cannot skip the check", () => {
    const session = approvedSession();
    const edited = buildExports({
      session,
      schema,
      draft: { ...draftFor(session, `${CLEAN_DRAFT} and 9000 more`), edited: true },
      checklist: [],
    });
    if (!edited.ok) throw new Error("expected exports");
    expect(edited.flagsLeft).toBe(1);
    expect(edited.markdown).toBeNull();
  });

  it("ignores a draft written from an older approval", () => {
    const session = approvedSession();
    const stale: DraftState = { text: "Inspiration\nWe invented 99999 things", recordHash: "older", acknowledged: [], edited: false };
    const bundle = buildExports({ session, schema, draft: stale, checklist: [] });
    if (!bundle.ok) throw new Error("expected exports");
    expect(bundle.flagsLeft).toBe(0);
    expect(bundle.draftSections).toBe(0);
    expect(bundle.markdown?.content).not.toContain("99999");
  });

  it("refuses a session that is not approved (R5.2)", () => {
    expect(buildExports({ session: checkedSession(), schema, draft: null, checklist: [] })).toEqual({
      ok: false,
      code: "not-approved",
    });
  });

  it("refuses when the record changed after approval (R5.2)", () => {
    const approved = approvedSession();
    const tampered: Session = {
      ...approved,
      fields: { ...approved.fields, "/tagline": { status: "confirmed", value: "Changed after approval", source: SOURCE } },
    };
    expect(buildExports({ session: tampered, schema, draft: null, checklist: [] })).toEqual({
      ok: false,
      code: "changed-since-approval",
    });
  });
});
