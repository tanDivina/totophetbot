import { readFileSync } from "node:fs";
import { change, createSession, loadSchema, serialize } from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import { EMPTY_FLOW } from "../src/web/flow.js";
import {
  STORAGE_KEY,
  UNAVAILABLE_STORAGE,
  clearSession,
  loadSession,
  saveSession,
  type StorageLike,
} from "../src/web/storage.js";
import { SOURCE, schema } from "./helpers/approved.js";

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

const raw = JSON.parse(readFileSync(new URL("../schema.json", import.meta.url), "utf8")) as Record<string, unknown>;
const otherSchema = loadSchema({ ...raw, $id: "https://example.com/another-schema.json" });

function sampleSession() {
  let session = createSession(schema, { language: "es" });
  session = change(session, "/recipe/dishName", "Arroz con leche de la Abuela Lola", SOURCE);
  session = change(session, "/recipe/ingredients/0/original_words", "un puñito", SOURCE);
  return session;
}

describe("save and resume in the browser (R10.6)", () => {
  it("returns none when nothing is saved", () => {
    expect(loadSession(new MemoryStorage(), schema)).toEqual({ status: "none" });
  });

  it("saves the session with serialize and resumes the same session and flow", () => {
    const storage = new MemoryStorage();
    const session = sampleSession();
    const flow = { optionalAsked: ["/recipe/tips"], declined: ["/recipe/ingredients:1"], forced: ["/recipe/story"] };
    expect(saveSession(storage, session, flow)).toBe(true);

    const loaded = loadSession(storage, schema);
    expect(loaded.status).toBe("restored");
    if (loaded.status !== "restored") return;
    expect(serialize(loaded.session)).toBe(serialize(session));
    expect(loaded.session).toEqual(session);
    expect(loaded.flow).toEqual(flow);
  });

  it("restores every answer given so far, including the person's own words", () => {
    const storage = new MemoryStorage();
    saveSession(storage, sampleSession());
    const loaded = loadSession(storage, schema);
    if (loaded.status !== "restored") throw new Error("expected a restored session");
    expect(loaded.session.language).toBe("es");
    expect(loaded.session.fields["/recipe/dishName"]).toMatchObject({
      status: "confirmed",
      value: "Arroz con leche de la Abuela Lola",
    });
    expect(loaded.session.fields["/recipe/ingredients/0/original_words"]).toMatchObject({
      status: "confirmed",
      value: "un puñito",
    });
  });

  it("saves again after each answer: the latest save replaces the earlier one", () => {
    const storage = new MemoryStorage();
    const first = sampleSession();
    saveSession(storage, first);
    const second = change(first, "/recipe/taughtBy", "Abuela Lola", SOURCE);
    saveSession(storage, second);
    const loaded = loadSession(storage, schema);
    if (loaded.status !== "restored") throw new Error("expected a restored session");
    expect(loaded.session.fields["/recipe/taughtBy"]).toMatchObject({ status: "confirmed", value: "Abuela Lola" });
    expect(storage.items.size).toBe(1);
  });

  it("stores the session text produced by serialize, under one key", () => {
    const storage = new MemoryStorage();
    const session = sampleSession();
    saveSession(storage, session);
    expect([...storage.items.keys()]).toEqual([STORAGE_KEY]);
    const envelope = JSON.parse(storage.items.get(STORAGE_KEY) ?? "{}") as { version: number; session: string };
    expect(envelope.version).toBe(1);
    expect(envelope.session).toBe(serialize(session));
  });

  it("discards a session saved under another schema id, and removes it", () => {
    const storage = new MemoryStorage();
    saveSession(storage, sampleSession());
    expect(otherSchema.id).not.toBe(schema.id);

    expect(loadSession(storage, otherSchema)).toEqual({ status: "discarded", reason: "schema-mismatch" });
    expect(storage.items.size).toBe(0);
    // The next load starts clean.
    expect(loadSession(storage, otherSchema)).toEqual({ status: "none" });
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
      expect(loadSession(storage, schema), saved).toEqual({ status: "discarded", reason: "invalid" });
      expect(storage.items.size).toBe(0);
    }
  });

  it("falls back to an empty flow when the saved flow is malformed", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, session: serialize(sampleSession()), flow: { forced: [1], declined: "x" } }),
    );
    const loaded = loadSession(storage, schema);
    expect(loaded.status).toBe("restored");
    if (loaded.status === "restored") expect(loaded.flow).toEqual(EMPTY_FLOW);
  });

  it("clearSession removes the saved interview", () => {
    const storage = new MemoryStorage();
    saveSession(storage, sampleSession());
    clearSession(storage);
    expect(storage.items.size).toBe(0);
  });
});

describe("the storage error path (R10.8)", () => {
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

  it("reports a refused save as false, so the page can show the error, and never throws", () => {
    expect(saveSession(blocked, sampleSession())).toBe(false);
    expect(loadSession(blocked, schema)).toEqual({ status: "none" });
    expect(() => clearSession(blocked)).not.toThrow();
  });

  it("treats a full storage as a refused save and leaves the earlier save alone", () => {
    const storage = new MemoryStorage();
    expect(saveSession(storage, sampleSession())).toBe(true);
    const before = storage.items.get(STORAGE_KEY);
    const full: StorageLike = {
      getItem: (key) => storage.getItem(key),
      setItem: () => {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      },
      removeItem: (key) => storage.removeItem(key),
    };
    expect(saveSession(full, change(sampleSession(), "/recipe/tips", "Stir all the time.", SOURCE))).toBe(false);
    expect(storage.items.get(STORAGE_KEY)).toBe(before);
  });

  it("has a stand-in storage for a browser that gives none, and it behaves as blocked", () => {
    expect(saveSession(UNAVAILABLE_STORAGE, sampleSession())).toBe(false);
    expect(loadSession(UNAVAILABLE_STORAGE, schema)).toEqual({ status: "none" });
    expect(() => clearSession(UNAVAILABLE_STORAGE)).not.toThrow();
  });
});
