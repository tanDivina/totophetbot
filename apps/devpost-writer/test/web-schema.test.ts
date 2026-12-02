import { SessionError, createSession, resume, serialize, type LoadedSchema } from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import { canonicalRepoUrl, devpostSchema, pinSchema, schemaForRepo } from "../src/web/schema.js";
import { REPO_URL } from "./helpers/web.js";

const paths = (schema: LoadedSchema): string[] => schema.fields({ arrays: {} }).map((f) => f.path);

describe("devpostSchema", () => {
  it("is the schema in schema.json", () => {
    expect(devpostSchema.id).toBe("https://totophetbot.dev/schemas/devpost-writer.json");
    expect(devpostSchema.hasField("/tagline")).toBe(true);
  });
});

describe("canonicalRepoUrl", () => {
  it("gives the canonical GitHub repo link", () => {
    expect(canonicalRepoUrl("github.com/example/lantern-guide.git/")).toBe(REPO_URL);
    expect(canonicalRepoUrl(`${REPO_URL}/tree/main`)).toBe(REPO_URL);
  });

  it("gives undefined for anything else", () => {
    for (const input of [undefined, "", "not a link", "https://gitlab.com/a/b", "https://github.com/onlyowner"]) {
      expect(canonicalRepoUrl(input)).toBeUndefined();
    }
  });
});

describe("schemaForRepo (R2.3)", () => {
  it("uses the plain schema when no repo was read", () => {
    expect(schemaForRepo(undefined)).toBe(devpostSchema);
    expect(schemaForRepo("not a link")).toBe(devpostSchema);
  });

  it("pins the repo URL answer to the repo that was read", () => {
    const pinned = schemaForRepo(REPO_URL);
    expect(pinned.validateField("/repoUrl", REPO_URL).ok).toBe(true);
    expect(pinned.validateField("/repoUrl", "https://github.com/someone/else").ok).toBe(false);
    // The plain schema accepts any GitHub repo.
    expect(devpostSchema.validateField("/repoUrl", "https://github.com/someone/else").ok).toBe(true);
  });

  it("gives the copy its own schema id and the same fields", () => {
    const pinned = schemaForRepo(REPO_URL);
    expect(pinned.id).not.toBe(devpostSchema.id);
    expect(pinned.id.startsWith("sha256:")).toBe(true);
    expect(paths(pinned)).toEqual(paths(devpostSchema));
    expect(pinSchema("https://github.com/example/other").id).not.toBe(pinned.id);
  });

  it("builds the copy once per repo, however the link was written", () => {
    expect(schemaForRepo("github.com/example/lantern-guide.git")).toBe(schemaForRepo(REPO_URL));
  });

  it("names the exact link in the question, so a rejected answer can be fixed", () => {
    const info = schemaForRepo(REPO_URL)
      .fields({ arrays: {} })
      .find((f) => f.path === "/repoUrl");
    expect(String(info?.hint.question)).toContain(REPO_URL);
    expect(info?.hint.examples).toEqual([REPO_URL]);
    expect(info?.title).toBe("Repository URL");
    expect(info?.required).toBe(true);
  });

  it("keeps every other rule of the schema", () => {
    const pinned = schemaForRepo(REPO_URL);
    expect(pinned.validateField("/tagline", "x".repeat(200)).ok).toBe(true);
    expect(pinned.validateField("/tagline", "x".repeat(201)).ok).toBe(false);
    expect(pinned.validateField("/category", "Costume Party").ok).toBe(true);
    expect(pinned.validateField("/category", "Other").ok).toBe(false);
  });

  it("makes a session unusable under any other schema", () => {
    const pinned = schemaForRepo(REPO_URL);
    const text = serialize(createSession(pinned, { language: "en" }));
    expect(resume(text, pinned).schemaId).toBe(pinned.id);
    for (const other of [devpostSchema, pinSchema("https://github.com/example/other")]) {
      let error: unknown;
      try {
        resume(text, other);
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(SessionError);
      expect((error as SessionError).code).toBe("schema-mismatch");
    }
  });
});
