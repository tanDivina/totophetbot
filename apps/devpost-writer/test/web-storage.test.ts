import { createSession, serialize } from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import type { Requirement } from "../src/checklist/index.js";
import { EMPTY_FLOW } from "../src/web/flow.js";
import { devpostSchema, schemaForRepo } from "../src/web/schema.js";
import { EMPTY_SOURCES, type DraftState, type SourcesState } from "../src/web/sources.js";
import { STORAGE_KEY, clearState, loadState, saveState, type SavedState, type StorageLike } from "../src/web/storage.js";
import { FACTS, REPO_URL, checkedSession, pinnedSchema } from "./helpers/web.js";

class MemoryStorage implements StorageLike {
  readonly items = new Map<string, string>();
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
}

const REQUIREMENT: Requirement = {
  id: "r1",
  text: "The repo is public.",
  quote: "A public repository",
  document: "rules: What to submit",
  check: { type: "repoFact", fact: "isPublic" },
};

const DRAFT: DraftState = { text: "Inspiration\nWe got lost.", recordHash: "abc", acknowledged: ["number:3"], edited: true };

function plainState(): SavedState {
  return { session: checkedSession(), flow: EMPTY_FLOW, sources: EMPTY_SOURCES, draft: null };
}

function repoState(): SavedState {
  const sources: SourcesState = {
    repoUrlInput: "github.com/example/lantern-guide",
    rulesMode: "url",
    rulesText: "",
    rulesUrl: "https://example.devpost.com/rules",
    facts: FACTS,
    rulesDocNames: ["rules: What to submit"],
    requirements: [REQUIREMENT],
    checklist: "ready",
    messages: [{ tone: "ok", text: "Read the repo." }],
  };
  return {
    session: checkedSession(pinnedSchema()),
    flow: { optionalAsked: ["/demoUrl"], forced: ["/tagline"] },
    sources,
    draft: DRAFT,
  };
}

describe("save and resume in the browser (R6.3)", () => {
  it("returns none when nothing is saved", () => {
    expect(loadState(new MemoryStorage())).toEqual({ status: "none" });
  });

  it("saves under one key, with the session text produced by serialize", () => {
    const storage = new MemoryStorage();
    const state = plainState();
    expect(saveState(storage, state)).toBe(true);
    expect([...storage.items.keys()]).toEqual([STORAGE_KEY]);
    const envelope = JSON.parse(storage.items.get(STORAGE_KEY) ?? "{}") as { version: number; session: string };
    expect(envelope.version).toBe(1);
    expect(envelope.session).toBe(serialize(state.session));
  });

  it("resumes the same state: session, flow, sources and draft", () => {
    const storage = new MemoryStorage();
    const state = plainState();
    saveState(storage, state);
    const loaded = loadState(storage);
    expect(loaded.status).toBe("restored");
    if (loaded.status !== "restored") return;
    expect(serialize(loaded.saved.session)).toBe(serialize(state.session));
    expect(loaded.saved.session).toEqual(state.session);
    expect(loaded.saved.flow).toEqual(EMPTY_FLOW);
    expect(loaded.saved.sources).toEqual(EMPTY_SOURCES);
    expect(loaded.saved.draft).toBeNull();
    expect(loaded.schema).toBe(devpostSchema);
  });

  it("resumes a session made for a repo under the schema pinned to that repo", () => {
    const storage = new MemoryStorage();
    const state = repoState();
    saveState(storage, state);
    const loaded = loadState(storage);
    expect(loaded.status).toBe("restored");
    if (loaded.status !== "restored") return;
    expect(loaded.schema).toBe(schemaForRepo(REPO_URL));
    expect(loaded.saved.session).toEqual(state.session);
    expect(loaded.saved.flow).toEqual(state.flow);
    expect(loaded.saved.sources).toEqual(state.sources);
    expect(loaded.saved.draft).toEqual(DRAFT);
  });

  it("discards a session saved under another schema id, and removes it", () => {
    const storage = new MemoryStorage();
    saveState(storage, plainState());
    // The same session read under the schema for a repo: the ids differ.
    const loaded = loadState(storage, () => pinnedSchema());
    expect(loaded).toEqual({ status: "discarded", reason: "schema-mismatch" });
    expect(storage.items.size).toBe(0);
    // The next load starts clean.
    expect(loadState(storage)).toEqual({ status: "none" });
  });

  it("discards a repo session whose sources lost the repo facts", () => {
    const storage = new MemoryStorage();
    const state = repoState();
    const { facts: _facts, ...withoutFacts } = state.sources;
    saveState(storage, { ...state, sources: withoutFacts });
    expect(loadState(storage)).toEqual({ status: "discarded", reason: "schema-mismatch" });
    expect(storage.items.size).toBe(0);
  });

  it("discards text that is not JSON, the wrong envelope, and a damaged session", () => {
    for (const saved of [
      "not json",
      "[]",
      JSON.stringify({ version: 2, session: "{}" }),
      JSON.stringify({ version: 1 }),
      JSON.stringify({ version: 1, session: "{}" }),
      JSON.stringify({ version: 1, session: "not json" }),
    ]) {
      const storage = new MemoryStorage();
      storage.setItem(STORAGE_KEY, saved);
      expect(loadState(storage), saved).toEqual({ status: "discarded", reason: "invalid" });
      expect(storage.items.size).toBe(0);
    }
  });

  it("falls back to empty values when the saved flow, sources or draft are malformed", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        session: serialize(createSession(devpostSchema, { language: "en" })),
        flow: { forced: [1], optionalAsked: "x" },
        sources: { facts: { ref: 1 }, requirements: [{ id: 1 }], messages: [{ tone: "loud" }] },
        draft: { text: 3 },
      }),
    );
    const loaded = loadState(storage);
    expect(loaded.status).toBe("restored");
    if (loaded.status !== "restored") return;
    expect(loaded.saved.flow).toEqual(EMPTY_FLOW);
    expect(loaded.saved.sources).toEqual(EMPTY_SOURCES);
    expect(loaded.saved.draft).toBeNull();
  });

  it("clearState removes the saved interview", () => {
    const storage = new MemoryStorage();
    saveState(storage, plainState());
    clearState(storage);
    expect(storage.items.size).toBe(0);
  });

  it("does not throw when the browser blocks storage", () => {
    const blocked: StorageLike = {
      getItem() {
        throw new Error("blocked");
      },
      setItem() {
        throw new Error("quota");
      },
      removeItem() {
        throw new Error("blocked");
      },
    };
    expect(saveState(blocked, plainState())).toBe(false);
    expect(loadState(blocked)).toEqual({ status: "none" });
    expect(() => clearState(blocked)).not.toThrow();
  });
});
