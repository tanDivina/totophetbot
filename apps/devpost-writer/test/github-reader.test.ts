import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createSession, loadSchema } from "@totophetbot/skeleton";
import {
  MAX_DOCUMENT_CHARS,
  MAX_KIRO_FILES,
  describeSourceError,
  parseRepoUrl,
  readRepo,
  type RepoRef,
  type Result,
  type SourceError,
} from "../src/sources/index.js";
import { KIRO_TREE, REPO, fixtureFetch, loadFixture, type Fixture } from "./helpers/github-fixture.js";

const ref: RepoRef = { owner: "example", repo: "totophetbot", url: "https://github.com/example/totophetbot" };

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`expected ok, got ${result.error.kind}`);
  return result.value;
}

function errorOf<T>(result: Result<T>): SourceError {
  if (result.ok) throw new Error("expected an error");
  return result.error;
}

/** Replace the top-level listing with the same entries minus the named ones. */
function dropFromRoot(fixture: Fixture, ...names: string[]): void {
  const listing = fixture[`${REPO}/contents`];
  if (!listing || !Array.isArray(listing.body)) throw new Error("fixture has no root listing");
  listing.body = (listing.body as { name: string }[]).filter((e) => !names.includes(e.name));
}

// ---------------------------------------------------------------- parseRepoUrl

describe("parseRepoUrl", () => {
  const good: [string, string][] = [
    ["https://github.com/example/totophetbot", "https://github.com/example/totophetbot"],
    ["https://github.com/example/totophetbot/", "https://github.com/example/totophetbot"],
    ["https://github.com/example/totophetbot.git", "https://github.com/example/totophetbot"],
    ["https://github.com/example/totophetbot/tree/main/apps", "https://github.com/example/totophetbot"],
    ["https://www.github.com/example/totophetbot", "https://github.com/example/totophetbot"],
    ["http://github.com/example/totophetbot", "https://github.com/example/totophetbot"],
    ["github.com/example/totophetbot", "https://github.com/example/totophetbot"],
    ["  https://github.com/example/totophetbot?tab=readme  ", "https://github.com/example/totophetbot"],
    ["https://github.com/Some-Org/my.repo_1", "https://github.com/Some-Org/my.repo_1"],
  ];

  it.each(good)("accepts %s", (input, canonical) => {
    const parsed = unwrap(parseRepoUrl(input));
    expect(parsed.url).toBe(canonical);
    expect(canonical.endsWith(`/${parsed.owner}/${parsed.repo}`)).toBe(true);
  });

  const bad = [
    "",
    "   ",
    "not a url",
    "https://github.com",
    "https://github.com/example",
    "https://gitlab.com/example/totophetbot",
    "https://github.com.evil.example/example/totophetbot",
    "https://user:pass@github.com/example/totophetbot",
    "https://github.com:8080/example/totophetbot",
    "ftp://github.com/example/totophetbot",
    "git@github.com:example/totophetbot.git",
    "https://github.com/-bad/totophetbot",
    "https://github.com/example/bad%20name",
    "https://github.com/example/..",
    `https://github.com/example/${"x".repeat(400)}`,
  ];

  it.each(bad)("rejects %j as bad-url", (input) => {
    expect(errorOf(parseRepoUrl(input))).toEqual({ kind: "bad-url" });
  });
});

// ---------------------------------------------------------------- readRepo, happy path

describe("readRepo with a full public repo", () => {
  it("reads facts and documents with the repo path as provenance", async () => {
    const fixture = loadFixture();
    const { fetchFn, calls, unmapped } = fixtureFetch(fixture);
    const read = unwrap(await readRepo(ref, fetchFn));

    expect(unmapped).toEqual([]);
    expect(read.facts).toEqual({
      ref,
      isPublic: true,
      defaultBranch: "main",
      createdAt: "2026-11-10T19:42:11Z",
      fileList: [".gitignore", ".kiro", "LICENSE", "README.md", "apps", "package.json", "skeleton"],
      licenseFile: { path: "LICENSE", spdxId: "MIT", osiApproved: true },
      manifest: { path: "package.json", text: fixture[`${REPO}/contents/package.json`]?.body },
      hasKiroDir: true,
      kiro: {
        specs: [".kiro/specs/devpost-writer/requirements.md", ".kiro/specs/devpost-writer/tasks.md"],
        steering: [".kiro/steering/product.md", ".kiro/steering/tech.md"],
        hooks: [".kiro/hooks/lint-on-save.kiro.hook"],
      },
      truncated: [],
    });

    expect(read.documents.map((d) => d.name)).toEqual([
      "README.md",
      "LICENSE",
      "package.json",
      ".kiro/steering/product.md",
      ".kiro/steering/tech.md",
      ".kiro/hooks/lint-on-save.kiro.hook",
      ".kiro/specs/devpost-writer/requirements.md",
      ".kiro/specs/devpost-writer/tasks.md",
    ]);
    const readme = read.documents.find((d) => d.name === "README.md");
    expect(readme?.text).toBe(fixture[`${REPO}/contents/README.md`]?.body);

    // R1.5: the only outbound host is the GitHub API.
    expect(calls.length).toBe(12);
    expect(calls.every((url) => url.startsWith("https://api.github.com/"))).toBe(true);
  });

  it("does not read .kiro/settings, which can hold tokens", async () => {
    const { fetchFn, calls } = fixtureFetch(loadFixture());
    const read = unwrap(await readRepo(ref, fetchFn));
    expect(calls.some((url) => url.includes("settings"))).toBe(false);
    expect(read.documents.some((d) => d.name.includes("settings"))).toBe(false);
    expect(JSON.stringify(read.facts.kiro)).not.toContain("settings");
  });

  it("produces documents that seed a skeleton session", async () => {
    const schema = loadSchema(
      JSON.parse(readFileSync(new URL("../schema.json", import.meta.url), "utf8")) as unknown,
    );
    const { fetchFn } = fixtureFetch(loadFixture());
    const read = unwrap(await readRepo(ref, fetchFn));
    const session = createSession(schema, { language: "en", documents: read.documents });
    expect(session.documents.map((d) => d.name)).toEqual(read.documents.map((d) => d.name));
    expect(session.documents[0]?.text).toContain("Tot op het Bot");
  });
});

// ---------------------------------------------------------------- optional parts

describe("readRepo with optional parts missing", () => {
  it("handles a repo with no license file", async () => {
    const fixture = loadFixture();
    fixture[`${REPO}/license`] = { status: 404, body: { message: "Not Found" } };
    delete fixture[`${REPO}/contents/LICENSE`];
    dropFromRoot(fixture, "LICENSE");
    const { fetchFn, unmapped } = fixtureFetch(fixture);

    const read = unwrap(await readRepo(ref, fetchFn));
    expect(unmapped).toEqual([]);
    expect(read.facts.licenseFile).toBeUndefined();
    expect("licenseFile" in read.facts).toBe(false);
    expect(read.documents.map((d) => d.name)).not.toContain("LICENSE");
  });

  it("handles a repo with no .kiro folder", async () => {
    const fixture = loadFixture();
    dropFromRoot(fixture, ".kiro");
    for (const key of Object.keys(fixture)) {
      if (key.includes(".kiro") || key === KIRO_TREE) delete fixture[key];
    }
    const { fetchFn, unmapped } = fixtureFetch(fixture);

    const read = unwrap(await readRepo(ref, fetchFn));
    expect(unmapped).toEqual([]);
    expect(read.facts.hasKiroDir).toBe(false);
    expect(read.facts.kiro).toEqual({ specs: [], steering: [], hooks: [] });
    expect(read.documents.map((d) => d.name)).toEqual(["README.md", "LICENSE", "package.json"]);
  });

  it("handles a repo with no manifest", async () => {
    const fixture = loadFixture();
    dropFromRoot(fixture, "package.json");
    delete fixture[`${REPO}/contents/package.json`];
    const { fetchFn, unmapped } = fixtureFetch(fixture);

    const read = unwrap(await readRepo(ref, fetchFn));
    expect(unmapped).toEqual([]);
    expect("manifest" in read.facts).toBe(false);
    expect(read.documents.map((d) => d.name)).not.toContain("package.json");
  });

  it("uses the first manifest it knows when package.json is absent", async () => {
    const fixture = loadFixture();
    dropFromRoot(fixture, "package.json");
    delete fixture[`${REPO}/contents/package.json`];
    const listing = fixture[`${REPO}/contents`];
    (listing?.body as unknown[]).push({
      name: "pyproject.toml",
      path: "pyproject.toml",
      sha: "1212121212121212121212121212121212121212",
      size: 30,
      type: "file",
    });
    fixture[`${REPO}/contents/pyproject.toml`] = { status: 200, body: '[project]\nname = "totophetbot"\n' };
    const { fetchFn, unmapped } = fixtureFetch(fixture);

    const read = unwrap(await readRepo(ref, fetchFn));
    expect(unmapped).toEqual([]);
    expect(read.facts.manifest?.path).toBe("pyproject.toml");
  });

  it("treats a missing top-level listing as an empty repo", async () => {
    const fixture = loadFixture();
    fixture[`${REPO}/license`] = { status: 404, body: { message: "Not Found" } };
    fixture[`${REPO}/contents`] = { status: 404, body: { message: "This repository is empty." } };
    const { fetchFn } = fixtureFetch(fixture);

    const read = unwrap(await readRepo(ref, fetchFn));
    expect(read.facts.fileList).toEqual([]);
    expect(read.facts.hasKiroDir).toBe(false);
    expect(read.documents).toEqual([]);
  });
});

// ---------------------------------------------------------------- license ids

describe("readRepo license ids", () => {
  function withSpdx(spdx: string): Fixture {
    const fixture = loadFixture();
    const license = fixture[`${REPO}/license`];
    if (!license) throw new Error("fixture has no license");
    license.body = { name: "LICENSE", path: "LICENSE", license: { key: "x", name: "X", spdx_id: spdx } };
    return fixture;
  }

  it("marks a known non-OSI license as not approved", async () => {
    const { fetchFn } = fixtureFetch(withSpdx("CC-BY-4.0"));
    const read = unwrap(await readRepo(ref, fetchFn));
    expect(read.facts.licenseFile).toEqual({ path: "LICENSE", spdxId: "CC-BY-4.0", osiApproved: false });
  });

  it("leaves osiApproved out for an id it does not recognize", async () => {
    const { fetchFn } = fixtureFetch(withSpdx("Custom-1.0"));
    const read = unwrap(await readRepo(ref, fetchFn));
    expect(read.facts.licenseFile).toEqual({ path: "LICENSE", spdxId: "Custom-1.0" });
    expect("osiApproved" in (read.facts.licenseFile ?? {})).toBe(false);
  });

  it("leaves both out when GitHub could not identify the license", async () => {
    const { fetchFn } = fixtureFetch(withSpdx("NOASSERTION"));
    const read = unwrap(await readRepo(ref, fetchFn));
    expect(Object.keys(read.facts.licenseFile ?? {})).toEqual(["path"]);
  });
});

// ---------------------------------------------------------------- size limits

describe("readRepo size limits", () => {
  it("cuts a long document at the limit and lists it in truncated", async () => {
    const fixture = loadFixture();
    fixture[`${REPO}/contents/README.md`] = { status: 200, body: "a".repeat(MAX_DOCUMENT_CHARS + 5000) };
    const { fetchFn } = fixtureFetch(fixture);

    const read = unwrap(await readRepo(ref, fetchFn));
    const readme = read.documents.find((d) => d.name === "README.md");
    expect(readme?.text.length).toBe(MAX_DOCUMENT_CHARS);
    expect(read.facts.truncated).toEqual(["README.md"]);
  });

  it("does not list a document that fits exactly", async () => {
    const fixture = loadFixture();
    fixture[`${REPO}/contents/README.md`] = { status: 200, body: "a".repeat(MAX_DOCUMENT_CHARS) };
    const { fetchFn } = fixtureFetch(fixture);

    const read = unwrap(await readRepo(ref, fetchFn));
    expect(read.facts.truncated).toEqual([]);
  });

  it("reads at most the file cap and lists every path in the facts", async () => {
    const fixture = loadFixture();
    for (const key of Object.keys(fixture)) {
      if (key.includes("/contents/.kiro/")) delete fixture[key];
    }
    const total = MAX_KIRO_FILES + 5;
    const names = Array.from({ length: total }, (_, i) => `note-${String(i).padStart(2, "0")}.md`);
    fixture[KIRO_TREE] = {
      status: 200,
      body: {
        truncated: false,
        tree: names.map((n) => ({ path: `steering/${n}`, type: "blob", sha: "ab".repeat(20), size: 10 })),
      },
    };
    // Only the first MAX_KIRO_FILES files exist in the fixture. A request for any other
    // file would show up in `unmapped`.
    for (const n of names.slice(0, MAX_KIRO_FILES)) {
      fixture[`${REPO}/contents/.kiro/steering/${n}`] = { status: 200, body: `# ${n}\n` };
    }
    const { fetchFn, unmapped } = fixtureFetch(fixture);

    const read = unwrap(await readRepo(ref, fetchFn));
    expect(unmapped).toEqual([]);
    expect(read.facts.kiro.steering.length).toBe(total);
    const kiroDocs = read.documents.filter((d) => d.name.startsWith(".kiro/"));
    expect(kiroDocs.length).toBe(MAX_KIRO_FILES);
    expect(read.facts.truncated).toEqual(names.slice(MAX_KIRO_FILES).map((n) => `.kiro/steering/${n}`));
  });

  it("skips a .kiro file that is too large, and binary files", async () => {
    const fixture = loadFixture();
    const tree = fixture[KIRO_TREE];
    const body = tree?.body as { tree: unknown[] };
    body.tree.push(
      { path: "specs/devpost-writer/huge.md", type: "blob", sha: "ab".repeat(20), size: 500_000 },
      { path: "specs/devpost-writer/diagram.png", type: "blob", sha: "cd".repeat(20), size: 900 },
    );
    const { fetchFn, unmapped } = fixtureFetch(fixture);

    const read = unwrap(await readRepo(ref, fetchFn));
    expect(unmapped).toEqual([]);
    expect(read.facts.truncated).toEqual([".kiro/specs/devpost-writer/huge.md"]);
    expect(read.facts.kiro.specs).toContain(".kiro/specs/devpost-writer/diagram.png");
    expect(read.documents.map((d) => d.name)).not.toContain(".kiro/specs/devpost-writer/diagram.png");
  });
});

// ---------------------------------------------------------------- errors

describe("readRepo errors", () => {
  it("reports a private or missing repo as not-found-or-private and stops", async () => {
    const fixture: Fixture = { [REPO]: { status: 404, body: { message: "Not Found" } } };
    const { fetchFn, calls } = fixtureFetch(fixture);

    const result = await readRepo(ref, fetchFn);
    expect(errorOf(result)).toEqual({ kind: "not-found-or-private" });
    expect(calls.length).toBe(1);
  });

  it("treats a record that says private as not-found-or-private", async () => {
    const fixture = loadFixture();
    const record = fixture[REPO];
    if (!record) throw new Error("fixture has no repo record");
    record.body = { ...(record.body as object), private: true };
    const { fetchFn } = fixtureFetch(fixture);

    expect(errorOf(await readRepo(ref, fetchFn))).toEqual({ kind: "not-found-or-private" });
  });

  it("reports a rate limit with the reset time", async () => {
    const reset = 1_796_161_200;
    const fixture: Fixture = {
      [REPO]: {
        status: 403,
        headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(reset) },
        body: { message: "API rate limit exceeded for 203.0.113.7." },
      },
    };
    const { fetchFn } = fixtureFetch(fixture);

    expect(errorOf(await readRepo(ref, fetchFn))).toEqual({
      kind: "rate-limited",
      retryAfter: new Date(reset * 1000).toISOString(),
    });
  });

  it("reports a 429 with a retry-after header using the given clock", async () => {
    const fixture: Fixture = { [REPO]: { status: 429, headers: { "retry-after": "60" } } };
    const { fetchFn } = fixtureFetch(fixture);

    const result = await readRepo(ref, fetchFn, { now: () => 1_000_000 });
    expect(errorOf(result)).toEqual({ kind: "rate-limited", retryAfter: new Date(1_060_000).toISOString() });
  });

  it("reports a rate limit without a time when GitHub sends none", async () => {
    const fixture: Fixture = { [REPO]: { status: 429 } };
    const { fetchFn } = fixtureFetch(fixture);

    expect(errorOf(await readRepo(ref, fetchFn))).toEqual({ kind: "rate-limited" });
  });

  it("fails the whole read when the limit hits partway, never a partial read", async () => {
    const fixture = loadFixture();
    fixture[`${REPO}/contents/README.md`] = {
      status: 403,
      headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1796161200" },
    };
    const { fetchFn } = fixtureFetch(fixture);

    expect(errorOf(await readRepo(ref, fetchFn)).kind).toBe("rate-limited");
  });

  it("does not mistake a rate limit on the license call for a missing license", async () => {
    const fixture = loadFixture();
    fixture[`${REPO}/license`] = { status: 429, headers: { "retry-after": "30" } };
    const { fetchFn } = fixtureFetch(fixture);

    expect(errorOf(await readRepo(ref, fetchFn)).kind).toBe("rate-limited");
  });

  it("fails the read when one .kiro file hits the limit", async () => {
    const fixture = loadFixture();
    fixture[`${REPO}/contents/.kiro/hooks/lint-on-save.kiro.hook`] = { status: 429 };
    const { fetchFn } = fixtureFetch(fixture);

    expect(errorOf(await readRepo(ref, fetchFn)).kind).toBe("rate-limited");
  });

  it("skips a .kiro file that vanished between listing and reading", async () => {
    const fixture = loadFixture();
    fixture[`${REPO}/contents/.kiro/steering/tech.md`] = { status: 404 };
    const { fetchFn } = fixtureFetch(fixture);

    const read = unwrap(await readRepo(ref, fetchFn));
    expect(read.documents.map((d) => d.name)).not.toContain(".kiro/steering/tech.md");
    expect(read.facts.kiro.steering).toContain(".kiro/steering/tech.md");
  });

  it("maps a 403 with no rate-limit signal to network", async () => {
    const fixture: Fixture = { [REPO]: { status: 403, headers: { "x-ratelimit-remaining": "42" } } };
    const { fetchFn } = fixtureFetch(fixture);

    expect(errorOf(await readRepo(ref, fetchFn))).toEqual({ kind: "network" });
  });

  it("maps a server error to network", async () => {
    const { fetchFn } = fixtureFetch({ [REPO]: { status: 500 } });
    expect(errorOf(await readRepo(ref, fetchFn))).toEqual({ kind: "network" });
  });

  it("maps a dropped connection to network", async () => {
    const { fetchFn } = fixtureFetch({ [REPO]: { status: 0 } });
    expect(errorOf(await readRepo(ref, fetchFn))).toEqual({ kind: "network" });
  });

  it("maps a body that is not JSON to network", async () => {
    const { fetchFn } = fixtureFetch({ [REPO]: { status: 200, body: "<html>maintenance</html>" } });
    expect(errorOf(await readRepo(ref, fetchFn))).toEqual({ kind: "network" });
  });

  it("maps a repository record without a default branch to network", async () => {
    const fixture = loadFixture();
    fixture[REPO] = { status: 200, body: { name: "totophetbot", private: false } };
    const { fetchFn } = fixtureFetch(fixture);

    expect(errorOf(await readRepo(ref, fetchFn))).toEqual({ kind: "network" });
  });

  it("maps a malformed listing to network", async () => {
    const fixture = loadFixture();
    fixture[`${REPO}/contents`] = { status: 200, body: { not: "a list" } };
    const { fetchFn } = fixtureFetch(fixture);

    expect(errorOf(await readRepo(ref, fetchFn))).toEqual({ kind: "network" });
  });
});

// ---------------------------------------------------------------- plain-words messages

describe("describeSourceError", () => {
  const errors: SourceError[] = [
    { kind: "bad-url" },
    { kind: "not-found-or-private" },
    { kind: "rate-limited" },
    { kind: "rate-limited", retryAfter: "2026-12-01T21:05:00.000Z" },
    { kind: "network" },
  ];

  it.each(errors)("says what happened and that the interview goes on for %j", (error) => {
    const message = describeSourceError(error);
    expect(message).toMatch(/without (it|the repo)\.$/);
    expect(message).not.toMatch(/[\u2013\u2014]/);
  });

  it("names the repo may be private", () => {
    expect(describeSourceError({ kind: "not-found-or-private" })).toContain("private");
  });

  it("shows when to try again", () => {
    const message = describeSourceError({ kind: "rate-limited", retryAfter: "2026-12-01T21:05:00.000Z" });
    expect(message).toContain("2026-12-01 21:05 UTC");
  });
});
