import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadSchema } from "@totophetbot/skeleton";

const raw: unknown = JSON.parse(readFileSync(new URL("../schema.json", import.meta.url), "utf8"));

const validRecord = {
  projectName: "Tot op het Bot",
  tagline: "An open-source skeleton for AI interviewers.",
  inspiration: "Forms are boring and people leave gaps.",
  whatItDoes: "Interviews a builder until every field of a schema is filled.",
  howBuilt: "A TypeScript core library and a small Next.js app.",
  challenges: "Keeping the model from inventing answers.",
  accomplishments: "One skeleton drives two different apps.",
  learned: "Code should build the summary, not the model.",
  whatsNext: "Voice input and more apps.",
  builtWith: ["TypeScript", "Next.js", "Amazon Bedrock"],
  demoUrl: "https://example.com/demo",
  videoUrl: "https://example.com/video",
  videoLengthSeconds: 160,
  repoUrl: "https://github.com/example/totophetbot",
  license: "MIT",
  category: "Skeleton Crew",
  startDate: "2026-11-10",
  toolUsage: {
    specs: "Each feature has requirements, design and tasks.",
    steering: "Product, tech and structure files guide every session.",
  },
};

describe("devpost-writer schema", () => {
  const schema = loadSchema(raw);

  it("loads with the skeleton loader", () => {
    expect(schema.id).toBe("https://totophetbot.dev/schemas/devpost-writer.json");
    const paths = schema.fields({ arrays: {} }).map((f) => f.path);
    expect(paths).toContain("/tagline");
    expect(paths).toContain("/toolUsage/specs");
  });

  it("accepts a valid record", () => {
    expect(schema.validate(validRecord)).toEqual({ ok: true });
  });

  it("accepts a record with only the required fields", () => {
    const { demoUrl, videoUrl, videoLengthSeconds, startDate, toolUsage, ...required } = validRecord;
    void [demoUrl, videoUrl, videoLengthSeconds, startDate, toolUsage];
    expect(schema.validate(required)).toEqual({ ok: true });
  });

  it("rejects a tagline over 200 characters", () => {
    const result = schema.validate({ ...validRecord, tagline: "x".repeat(201) });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((i) => i.fields.includes("/tagline"))).toBe(true);
    }
  });

  it("rejects bad URLs, a bad category and a missing required field", () => {
    const { whatsNext, ...withoutWhatsNext } = validRecord;
    void whatsNext;
    const result = schema.validate({
      ...withoutWhatsNext,
      demoUrl: "not a url",
      repoUrl: "https://gitlab.com/example/repo",
      category: "Something else",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const flagged = new Set(result.issues.flatMap((i) => i.fields));
      expect(flagged).toContain("/demoUrl");
      expect(flagged).toContain("/repoUrl");
      expect(flagged).toContain("/category");
      expect(flagged).toContain("/whatsNext");
    }
  });

  it("checks a single field against its subschema", () => {
    expect(schema.validateField("/tagline", "Short and fine.").ok).toBe(true);
    expect(schema.validateField("/tagline", "x".repeat(201)).ok).toBe(false);
  });
});
