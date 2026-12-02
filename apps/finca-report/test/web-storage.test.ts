import { readFileSync } from "node:fs";
import { change, createSession, loadSchema, serialize, type Source } from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import { EMPTY_FLOW, type Flow } from "../src/web/flow.js";
import { STORAGE_KEY, clearSession, loadSession, saveSession, type StorageLike } from "../src/web/storage.js";

const raw = JSON.parse(readFileSync(new URL("../schema.json", import.meta.url), "utf8")) as Record<string, unknown>;
const schema = loadSchema(raw);
const SOURCE: Source = { kind: "reply", turn: 0, quote: "lote alto" };

function memory(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

const session = change(createSession(schema, { language: "es" }), "/plots/0/name", "lote alto", SOURCE);
const flow: Flow = { optionalAsked: ["/plots/0/workNotes"], declined: ["/plots:1"], forced: [] };

describe("saved report", () => {
  it("is empty when nothing was saved", () => {
    expect(loadSession(memory(), schema)).toEqual({ status: "none" });
  });

  it("comes back as it was saved, with the flow", () => {
    const storage = memory();
    expect(saveSession(storage, session, flow)).toBe(true);
    const loaded = loadSession(storage, schema);
    expect(loaded.status).toBe("restored");
    if (loaded.status !== "restored") return;
    expect(loaded.session).toEqual(session);
    expect(loaded.flow).toEqual(flow);
  });

  it("uses a key of its own, so it never reads another app's report", () => {
    expect(STORAGE_KEY).toContain("finca-report");
    const other = memory({ "totophetbot.tour-onboarding.v1": "{}" });
    expect(loadSession(other, schema)).toEqual({ status: "none" });
  });

  it("is removed on request", () => {
    const storage = memory();
    saveSession(storage, session);
    clearSession(storage);
    expect(storage.data.size).toBe(0);
  });

  it("is discarded when it was saved under another schema", () => {
    const other = loadSchema({ ...raw, $id: "https://example.com/other.json" });
    const storage = memory();
    saveSession(storage, createSession(other, { language: "es" }), EMPTY_FLOW);
    expect(loadSession(storage, schema)).toEqual({ status: "discarded", reason: "schema-mismatch" });
    expect(storage.data.size).toBe(0);
  });

  it("is discarded when it is damaged", () => {
    for (const text of ["not json", "[]", JSON.stringify({ version: 2, session: serialize(session) }), JSON.stringify({ version: 1, session: "{}" })]) {
      const storage = memory({ [STORAGE_KEY]: text });
      expect(loadSession(storage, schema)).toEqual({ status: "discarded", reason: "invalid" });
      expect(storage.data.size).toBe(0);
    }
  });

  it("does not throw when the browser blocks storage", () => {
    const blocked: StorageLike = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadSession(blocked, schema)).toEqual({ status: "none" });
    expect(saveSession(blocked, session)).toBe(false);
    expect(() => clearSession(blocked)).not.toThrow();
  });
});
