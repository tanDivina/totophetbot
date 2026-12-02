import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { VOICE_NOTICES } from "../src/voice/index.js";
import { STRINGS } from "../src/web/strings.js";
import type { Topic } from "../src/web/flow.js";

// Words of the web skin, and the rules for what the skin's source may contain.

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const EM_DASH = "\u2014";
const EN_DASH = "\u2013";
const CEREMONIAL = new RegExp(["cere", "monial"].join(""), "i");
const EMOJI = /\p{Extended_Pictographic}/u;

/** Every text of a strings table, with the functions called on sample input. */
function textsOf(table: Record<string, unknown>): string[] {
  const out: string[] = [];
  const topics: Topic[] = ["plot", "harvest", "worker", "pest", "input"];
  for (const value of Object.values(table)) {
    if (typeof value === "string") out.push(value);
    else if (typeof value === "function") {
      const fn = value as (...args: unknown[]) => unknown;
      const results = [fn(1, "lote alto"), fn(2, true), fn("x"), ...topics.map((topic) => fn(topic, "lote alto"))];
      for (const result of results) {
        if (typeof result === "string") out.push(result);
        else if (typeof result === "object" && result !== null) out.push(...Object.values(result).filter((v): v is string => typeof v === "string"));
      }
    }
  }
  return out;
}

function filesUnder(dir: string, extensions: readonly string[]): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) found.push(...filesUnder(full, extensions));
    else if (extensions.some((ext) => name.endsWith(ext))) found.push(full);
  }
  return found;
}

describe("web strings", () => {
  it("have the same keys in Spanish and English", () => {
    expect(Object.keys(STRINGS.es).sort()).toEqual(Object.keys(STRINGS.en).sort());
  });

  it("have a text for every item, and none of them is empty", () => {
    for (const lang of ["es", "en"] as const) {
      const texts = textsOf(STRINGS[lang] as unknown as Record<string, unknown>);
      expect(texts.length).toBeGreaterThan(60);
      for (const text of texts) expect(text.trim(), `${lang}: ${text}`).not.toBe("");
    }
  });

  it("have no em dash, no en dash, no emoji, and never call cacao ceremonial", () => {
    for (const lang of ["es", "en"] as const) {
      for (const text of textsOf(STRINGS[lang] as unknown as Record<string, unknown>)) {
        expect(text).not.toContain(EM_DASH);
        expect(text).not.toContain(EN_DASH);
        expect(text).not.toMatch(EMOJI);
        expect(text).not.toMatch(CEREMONIAL);
      }
    }
  });

  it("give every 'another one?' question a title and two buttons, in both languages", () => {
    for (const lang of ["es", "en"] as const) {
      for (const topic of ["plot", "harvest", "worker", "pest", "input"] as const) {
        const text = STRINGS[lang].another(topic, "lote alto");
        expect(text.title).toMatch(/\?$/);
        expect(text.yes).not.toBe("");
        expect(text.no).not.toBe("");
      }
    }
  });

  it("name the plot in the harvest question only when it is known", () => {
    expect(STRINGS.es.another("harvest", "lote alto").title).toContain("lote alto");
    expect(STRINGS.es.another("harvest").title).toContain("este lote");
  });

  it("have the voice notices in both languages with the same codes", () => {
    expect(Object.keys(VOICE_NOTICES.es).sort()).toEqual(Object.keys(VOICE_NOTICES.en).sort());
  });
});

describe("source rules for the web skin", () => {
  const files = [
    ...filesUnder(join(ROOT, "app"), [".ts", ".tsx", ".css"]),
    ...filesUnder(join(ROOT, "src", "web"), [".ts"]),
    join(ROOT, "next.config.mjs"),
  ];
  const read = (file: string): string => readFileSync(file, "utf8");
  const name = (file: string): string => relative(ROOT, file);

  it("finds the files it is supposed to check", () => {
    const names = files.map(name);
    expect(names).toContain(join("app", "api", "turn", "route.ts"));
    expect(names).toContain(join("app", "_components", "App.tsx"));
    expect(names).toContain(join("src", "web", "turn.ts"));
  });

  it("has no em dash, no en dash, no emoji and no 'ceremonial'", () => {
    for (const file of files) {
      const text = read(file);
      expect(text, name(file)).not.toContain(EM_DASH);
      expect(text, name(file)).not.toContain(EN_DASH);
      expect(text, name(file)).not.toMatch(EMOJI);
      expect(text, name(file)).not.toMatch(CEREMONIAL);
    }
  });

  it("never records or uploads audio: only the browser's speech text is used", () => {
    const forbidden = [["Media", "Recorder"], ["get", "UserMedia"], ["Form", "Data"], ["Blo", "b"]].map((p) => p.join(""));
    for (const file of files) {
      for (const word of forbidden) expect(read(file), `${name(file)}: ${word}`).not.toContain(word);
    }
  });

  it("imports the skeleton through its public entry point only", () => {
    for (const file of files) {
      expect(read(file), name(file)).not.toMatch(/@totophetbot\/skeleton\//);
      expect(read(file), name(file)).not.toMatch(/skeleton\/src/);
    }
  });

  it("logs nothing but error classes and fixed labels", () => {
    for (const file of files) {
      const text = read(file);
      expect(text, name(file)).not.toMatch(/console\.(log|info|warn|debug|trace)\b/);
      for (const line of text.split("\n").filter((l) => l.includes("console.error("))) {
        expect(line, name(file)).not.toMatch(/reply|session|transcript|answer|body/i);
      }
    }
  });

  it("keeps the session in the browser and off the server's disk", () => {
    const route = read(join(ROOT, "app", "api", "turn", "route.ts"));
    expect(route).not.toMatch(/node:fs|writeFile|appendFile|localStorage|cookies\(/);
    const app = read(join(ROOT, "app", "_components", "App.tsx"));
    expect(app).toContain("localStorage");
  });
});
