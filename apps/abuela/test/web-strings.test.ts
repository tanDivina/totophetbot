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

type Phrase = (...args: unknown[]) => unknown;

/** Every string a table can produce, calling phrase functions with sample arguments. */
function texts(table: object): string[] {
  const out: string[] = [];
  for (const value of Object.values(table)) {
    if (typeof value === "string") out.push(value);
    else if (typeof value === "function") {
      out.push(String((value as Phrase)(3, "sal")), String((value as Phrase)(1)));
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

  it("phrases the ingredient headings with and without a name", () => {
    expect(STRINGS.en.ingredientHeading(2, "salt")).toBe("Ingredient 2: salt");
    expect(STRINGS.es.ingredientHeading(1)).toBe("Ingrediente 1");
    expect(STRINGS.en.amountHeading(1, "sal")).toBe("Ingredient 1: sal");
  });

  it("says that the browser cannot save the answers, in both languages", () => {
    expect(STRINGS.en.errorStorage).toContain("cannot save");
    expect(STRINGS.es.errorStorage).toContain("no puede guardar");
  });

  it("has a message for every error the route can send", () => {
    for (const lang of ["en", "es"] as const) {
      const t = STRINGS[lang];
      for (const text of [
        t.errorProviderNotConfigured,
        t.errorBadRequest,
        t.errorSession,
        t.errorModel,
        t.errorRateLimited,
        t.errorTooManyTurns,
        t.errorNetwork,
        t.errorTryAgain,
      ]) {
        expect(text.trim()).not.toBe("");
      }
    }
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
    expect(sources.some((f) => f.endsWith("globals.css"))).toBe(true);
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

  it("uses no icon set: the only SVG is drawn in Icons.tsx", () => {
    const code = sources.filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"));
    for (const file of code) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/react-icons|lucide|heroicons|fontawesome|@mui\/icons|phosphor/i);
      if (!file.endsWith("Icons.tsx")) expect(text, file).not.toContain("<svg");
    }
  });

  it("imports the skeleton only through its public entry point (R8.1)", () => {
    for (const file of sources.filter((f) => !f.endsWith(".css"))) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/@totophetbot\/skeleton\/|\/skeleton\/src/);
    }
  });

  it("writes no key, token or account id in code", () => {
    for (const file of sources.filter((f) => !f.endsWith(".css"))) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/accessKeyId|secretAccessKey|sessionToken|AKIA[0-9A-Z]{12}|sk-ant-/);
    }
  });

  it("creates the model provider only with createProviderFromEnv, never by class", () => {
    for (const file of sources.filter((f) => !f.endsWith(".css"))) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/new\s+(AnthropicProvider|BedrockProvider)\b/);
    }
    const route = readFileSync(join(APP_ROOT, "app/api/turn/route.ts"), "utf8");
    expect(route).toContain("createProviderFromEnv(process.env)");
  });

  it("uses the same turn guard settings as the other apps: MAX_TURNS and RATE_LIMIT_PER_MINUTE from the environment", () => {
    const route = readFileSync(join(APP_ROOT, "app/api/turn/route.ts"), "utf8");
    expect(route).toContain("createTurnGuard(turnGuardOptionsFromEnv(process.env))");
    expect(route).toContain("guard.checkRate(");
    expect(route).toContain("guard.checkTurns(");
  });

  it("logs no answer text from the route or the turn code", () => {
    for (const name of ["app/api/turn/route.ts", "src/web/turn.ts"]) {
      const text = readFileSync(join(APP_ROOT, name), "utf8");
      const calls = text.match(/console\.\w+\([^)]*\)/g) ?? [];
      for (const call of calls) expect(call, `${name}: ${call}`).not.toMatch(/reply|session|body|value|answer/i);
    }
  });
});

describe("mobile layout rules in the stylesheet (R10.2, R10.3)", () => {
  const css = readFileSync(join(APP_ROOT, "app/globals.css"), "utf8");

  it("sets a viewport that follows the device width", () => {
    const layout = readFileSync(join(APP_ROOT, "app/layout.tsx"), "utf8");
    expect(layout).toContain('width: "device-width"');
  });

  it("keeps every button, link button and summary at least 44px tall", () => {
    expect(css).toMatch(/--touch:\s*2\.75rem/);
    for (const selector of [/\.button\s*\{[^}]*min-height:\s*3rem/, /\.link-button\s*\{[^}]*min-height:\s*var\(--touch\)/]) {
      expect(css).toMatch(selector);
    }
    expect(css).toMatch(/\.segmented button\s*\{[^}]*min-height:\s*var\(--touch\)/);
    expect(css).toMatch(/\.disclosure > summary\s*\{[^}]*min-height:\s*3rem/);
  });

  it("lets long text wrap instead of scrolling sideways", () => {
    expect(css).toMatch(/\.question-text\s*\{[^}]*overflow-wrap:\s*anywhere/);
    expect(css).toMatch(/\.preview\s*\{[^}]*overflow:\s*auto/);
  });

  it("uses one accent colour", () => {
    const accents = css.match(/--accent[a-z-]*:/g) ?? [];
    expect(new Set(accents)).toEqual(new Set(["--accent:", "--accent-hover:", "--accent-soft:"]));
  });
});
