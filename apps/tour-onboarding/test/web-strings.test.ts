import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STRINGS } from "../src/web/strings.js";

const APP_ROOT = new URL("..", import.meta.url).pathname;

function filesUnder(dir: string, extensions: readonly string[]): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...filesUnder(full, extensions));
    else if (extensions.some((ext) => name.endsWith(ext))) out.push(full);
  }
  return out;
}

/** Every string a table can produce, calling phrase functions with sample arguments. */
function texts(table: object): string[] {
  const out: string[] = [];
  for (const value of Object.values(table)) {
    if (typeof value === "string") out.push(value);
    else if (typeof value === "function") {
      out.push(String((value as (...args: unknown[]) => unknown)(3, "Sendero")), String((value as (...args: unknown[]) => unknown)(1)));
    }
  }
  return out;
}

describe("web strings", () => {
  it("has the same keys, with the same kind of value, in English and Spanish", () => {
    expect(Object.keys(STRINGS.es).sort()).toEqual(Object.keys(STRINGS.en).sort());
    for (const key of Object.keys(STRINGS.en)) {
      const en = (STRINGS.en as unknown as Record<string, unknown>)[key];
      const es = (STRINGS.es as unknown as Record<string, unknown>)[key];
      expect(typeof es, key).toBe(typeof en);
    }
  });

  it("has no empty text", () => {
    for (const lang of ["en", "es"] as const) {
      for (const text of texts(STRINGS[lang])) expect(text.trim(), `${lang}: ${text}`).not.toBe("");
    }
  });

  it("uses the Spanish forms the Spanish interview uses (usted)", () => {
    expect(STRINGS.es.replyLabel).toBe("Su respuesta");
    expect(STRINGS.es.progress(2, 9)).toBe("2 de 9 respuestas necesarias");
    expect(STRINGS.en.progress(2, 9)).toBe("2 of 9 required answers");
  });

  it("phrases the tour heading with and without a name", () => {
    expect(STRINGS.en.tourHeading(2, "Night walk")).toBe("Tour 2: Night walk");
    expect(STRINGS.es.tourHeading(1)).toBe("Tour 1");
  });
});

describe("copy rules in the web skin", () => {
  const sources = [
    ...filesUnder(join(APP_ROOT, "app"), [".ts", ".tsx", ".css"]),
    ...filesUnder(join(APP_ROOT, "src/web"), [".ts"]),
    join(APP_ROOT, "next.config.mjs"),
  ];

  it("finds the files it is meant to check", () => {
    expect(sources.some((f) => f.endsWith("App.tsx"))).toBe(true);
    expect(sources.some((f) => f.endsWith("strings.ts"))).toBe(true);
    expect(sources.some((f) => f.endsWith("route.ts"))).toBe(true);
  });

  it("has no em dash in any web source or text", () => {
    for (const file of sources) expect(readFileSync(file, "utf8"), file).not.toContain("\u2014");
    for (const lang of ["en", "es"] as const) {
      for (const text of texts(STRINGS[lang])) expect(text).not.toContain("\u2014");
    }
  });

  it("uses no emoji", () => {
    const emoji = /\p{Extended_Pictographic}/u;
    for (const file of sources) expect(emoji.test(readFileSync(file, "utf8")), file).toBe(false);
  });

  it("imports the skeleton only through its public entry point (R6.1)", () => {
    for (const file of sources.filter((f) => !f.endsWith(".css"))) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/@totophetbot\/skeleton\/|\/skeleton\/src/);
    }
  });

  it("writes no AWS key, token or account id in code", () => {
    for (const file of sources.filter((f) => !f.endsWith(".css"))) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/accessKeyId|secretAccessKey|sessionToken|AKIA[0-9A-Z]{12}/);
    }
  });
});
