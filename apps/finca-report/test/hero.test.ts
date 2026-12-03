import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The paper-collage picture belongs to the first screen only. The skin is not rendered in these
// tests (the project has no DOM), so they read the component files, as the other skin tests do.

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const COMPONENTS = join(ROOT, "app", "_components");
const read = (...parts: string[]): string => readFileSync(join(ROOT, ...parts), "utf8");

describe("first screen picture", () => {
  it("ships the still and the loop", () => {
    expect(existsSync(join(ROOT, "public", "art", "finca.webp"))).toBe(true);
    expect(existsSync(join(ROOT, "public", "art", "finca-loop.mp4"))).toBe(true);
  });

  it("uses the still as the poster and as the fallback, and the loop is silent and plays inline", () => {
    const hero = read("app", "_components", "Hero.tsx");
    expect(hero).toContain('poster="/art/finca.webp"');
    expect(hero).toContain('src="/art/finca.webp"');
    expect(hero).toContain('src="/art/finca-loop.mp4"');
    for (const attribute of ["autoPlay", "muted", "loop", "playsInline"]) {
      expect(hero, attribute).toMatch(new RegExp(`\\n\\s+${attribute}\\n`));
    }
  });

  it("is decorative and has a fixed size, so the page does not jump", () => {
    const hero = read("app", "_components", "Hero.tsx");
    expect(hero).toContain('aria-hidden="true"');
    expect(hero).toMatch(/width=\{1600\}\s+height=\{900\}/);
    expect(hero).toMatch(/width=\{1280\}\s+height=\{720\}/);
    const css = read("app", "globals.css");
    expect(css).toMatch(/\.hero-media\s*\{[^}]*aspect-ratio:\s*16\s*\/\s*9/);
    expect(css).toMatch(/\.hero-media\s*\{[^}]*max-height:\s*30vh/);
  });

  it("shows only the still when the person asks for less motion", () => {
    expect(read("app", "_components", "Hero.tsx")).toContain("(prefers-reduced-motion: reduce)");
    expect(read("app", "globals.css")).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.hero-video\s*\{\s*display:\s*none;/,
    );
  });

  it("is drawn by the start screen", () => {
    const start = read("app", "_components", "StartScreen.tsx");
    expect(start).toContain('import { Hero } from "./Hero"');
    expect(start).toContain("<Hero />");
  });

  it("is drawn by no other component, so the interview and review screens have no video", () => {
    const others = readdirSync(COMPONENTS).filter(
      (name) => /\.(ts|tsx)$/.test(name) && name !== "Hero.tsx" && name !== "StartScreen.tsx",
    );
    expect(others).toContain("Interview.tsx");
    expect(others).toContain("Review.tsx");
    expect(others).toContain("App.tsx");
    for (const name of others) {
      const source = read("app", "_components", name);
      expect(source, name).not.toMatch(/<video|\/art\/|Hero/);
    }
  });

  it("shows the start screen only while there is no session", () => {
    const app = read("app", "_components", "App.tsx");
    expect(app).toMatch(/else if \(!session \|\| !prompt\) \{\s*content = <StartScreen onStart=\{start\} \/>;/);
    expect(app).not.toContain("<Hero");
  });

  it("has no caption that says how the picture was made", () => {
    const text = [read("app", "_components", "Hero.tsx"), read("app", "_components", "StartScreen.tsx")].join("\n");
    expect(text).not.toMatch(/\bAI\b|\bIA\b|generated|generada|figcaption/i);
  });
});
