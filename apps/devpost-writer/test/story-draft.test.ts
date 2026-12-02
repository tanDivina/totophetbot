import { describe, expect, it } from "vitest";
import {
  ExportError,
  FakeProvider,
  answer,
  approveSession,
  change,
  checkRecord,
  createSession,
  type Session,
  type Source,
} from "@totophetbot/skeleton";
import { buildStoryPrompt, checkClaims, generateStory } from "../src/story/index.js";
import { devpostSchema } from "./helpers/rules-fixture.js";

const schema = devpostSchema();

const SRC: Source = { kind: "reply", turn: 0, quote: "said by the person" };

const VALUES: Record<string, string> = {
  "/projectName": "Lantern Guide",
  "/tagline": "A guide for night hikers",
  "/inspiration": "We got lost on a trail after dark",
  "/whatItDoes": "Shows safe trails at night",
  "/howBuilt": "A small TypeScript app",
  "/challenges": "Keeping the maps small",
  "/accomplishments": "It works offline",
  "/learned": "Plain words help",
  "/whatsNext": "More trails",
  "/repoUrl": "https://github.com/example/lantern-guide",
  "/license": "MIT",
  "/category": "Skeleton Crew",
};

function withAnswers(): Session {
  let s = createSession(schema, { language: "en" });
  for (const [path, value] of Object.entries(VALUES)) s = answer(s, path, value, SRC);
  s = answer(s, "/builtWith", ["TypeScript", "Next.js"], SRC);
  return s;
}

function approved(): Session {
  return approveSession(checkRecord(withAnswers(), schema), schema, "2026-12-01T00:00:00.000Z");
}

const MADE_UP_DRAFT =
  "Lantern Guide helps night hikers. It serves 98765 hikers. Try it at https://made-up.example.net/app today.";

describe("story draft", () => {
  it("returns the model text as a draft and flags a made-up number and URL", async () => {
    const provider = new FakeProvider([{ text: `  ${MADE_UP_DRAFT}  ` }]);
    const session = approved();
    const draft = await generateStory(provider, session, schema);
    expect(draft.text).toBe(MADE_UP_DRAFT);
    expect(draft.recordHash).toBe(session.approval?.hash);
    expect(provider.remaining).toBe(0);

    const result = checkClaims(draft.text, VALUES, []);
    expect(result.ok).toBe(false);
    const flagged = result.flags.map((f) => [f.kind, f.text]);
    expect(flagged).toContainEqual(["number", "98765"]);
    expect(flagged).toContainEqual(["url", "https://made-up.example.net/app"]);
  });

  it("does not change the session", async () => {
    const session = approved();
    const before = JSON.stringify(session);
    await generateStory(new FakeProvider([{ text: "Hello." }]), session, schema);
    expect(JSON.stringify(session)).toBe(before);
  });

  it("sends a prompt built only from the approved record", async () => {
    const provider = new FakeProvider([{ text: "Story." }]);
    const session = approved();
    await generateStory(provider, session, schema);
    const request = provider.calls[0]?.request as { system: string; messages: { content: string }[] };
    const sent = [request.system, ...request.messages.map((m) => m.content)].join("\n");
    for (const value of Object.values(VALUES)) expect(sent).toContain(value);
    expect(sent).toContain("TypeScript");
    // The quote text that came from the person's reply is not part of the record.
    expect(sent).not.toContain(SRC.quote);
  });

  it("leaves a skipped field out of the record and names it as absent", () => {
    const session = approved();
    const built = buildStoryPrompt(approvedSummary(session));
    expect(built.messages[0]?.content).not.toContain("demoUrl");
    expect(built.system).toContain("Fields the person skipped");
  });

  it("refuses when the session is not approved", async () => {
    const provider = new FakeProvider([{ text: "Story." }]);
    const error = await generateStory(provider, withAnswers(), schema).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ExportError);
    expect((error as ExportError).code).toBe("not-approved");
    expect(provider.calls).toHaveLength(0);
  });

  it("refuses when the record changed after approval", async () => {
    const provider = new FakeProvider([{ text: "Story." }]);
    const edited = change(approved(), "/tagline", "Something else", SRC);
    const error = await generateStory(provider, edited, schema).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ExportError);
    expect(provider.calls).toHaveLength(0);
  });
});

import { requireApproved } from "@totophetbot/skeleton";
function approvedSummary(session: Session) {
  return requireApproved(session, schema).summary;
}
