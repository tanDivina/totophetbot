import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HERO_STILL, HERO_STILL_SIZE, HERO_VIDEO, HERO_VIDEO_SIZE } from "../src/web/art.js";
import { COPY } from "../src/web/copy.js";

// The illustration belongs to the first screen (sources) only. The components are not rendered
// here, because the tests run in plain Node, so these checks read the source files.

const appDir = new URL("../app/", import.meta.url);
const components = new URL("_components/", appDir);
const read = (url: URL): string => readFileSync(url, "utf8");
const component = (name: string): string => read(new URL(name, components));

describe("first screen illustration", () => {
  it("has both files in public/art", () => {
    expect(HERO_STILL).toBe("/art/builder.webp");
    expect(HERO_VIDEO).toBe("/art/builder-loop.mp4");
    for (const path of [HERO_STILL, HERO_VIDEO]) {
      const file = new URL(`../public${path}`, import.meta.url);
      expect(existsSync(file), path).toBe(true);
      expect(statSync(file).size, path).toBeGreaterThan(1000);
    }
  });

  it("gives the still and the video an aspect ratio, so the page does not jump", () => {
    expect(HERO_STILL_SIZE.width / HERO_STILL_SIZE.height).toBeCloseTo(16 / 9, 2);
    expect(HERO_VIDEO_SIZE.width / HERO_VIDEO_SIZE.height).toBeCloseTo(16 / 9, 2);
    const css = read(new URL("globals.css", appDir));
    expect(css).toMatch(/\.art-media\s*{[^}]*aspect-ratio:\s*16\s*\/\s*9/);
    expect(css).toMatch(/\.art-media\s*{[^}]*max-height:\s*30vh/);
  });

  it("uses the still as the poster and the fallback, and keeps the video decorative", () => {
    const hero = component("Hero.tsx");
    expect(hero).toContain("poster={HERO_STILL}");
    expect(hero).toContain("src={HERO_STILL}");
    expect(hero).toContain("src={HERO_VIDEO}");
    for (const attribute of ["autoPlay", "muted", "loop", "playsInline", 'aria-hidden="true"']) {
      expect(hero, attribute).toContain(attribute);
    }
    expect(hero).toContain("alt={COPY.heroAlt}");
    expect(hero).toContain("(prefers-reduced-motion: reduce)");
    expect(read(new URL("globals.css", appDir))).toMatch(
      /prefers-reduced-motion:\s*reduce\)\s*{\s*\.art-media video\s*{\s*display:\s*none/,
    );
  });

  it("describes the picture in a short plain alt text, with no mention of how it was made", () => {
    expect(COPY.heroAlt.length).toBeGreaterThan(10);
    expect(COPY.heroAlt.length).toBeLessThan(140);
    expect(COPY.heroAlt).not.toMatch(/\b(AI|generated|artificial)\b/i);
  });

  it("is shown by the sources screen", () => {
    const sources = component("Sources.tsx");
    expect(sources).toContain('import { Hero } from "./Hero"');
    expect(sources).toContain("<Hero />");
  });

  it("is not on the interview, the review or any other screen", () => {
    const names = readdirSync(components).filter((name) => name.endsWith(".tsx"));
    expect(names).toContain("Interview.tsx");
    expect(names).toContain("Review.tsx");
    for (const name of names) {
      if (name === "Hero.tsx" || name === "Sources.tsx") continue;
      const text = component(name);
      expect(text, name).not.toMatch(/<video|<Hero|\.\/Hero|\/art\/|HERO_|web\/art/);
    }
    for (const page of ["page.tsx", "interview/page.tsx", "review/page.tsx", "layout.tsx"]) {
      expect(read(new URL(page, appDir)), page).not.toMatch(/<video|<Hero|\/art\//);
    }
    // The three pages share App, and App draws Sources only for the sources screen.
    expect(component("App.tsx")).toContain('screen === "sources"');
  });

  it("has no em dash in the component, the constants or the styles", () => {
    const texts = [component("Hero.tsx"), read(new URL("../src/web/art.ts", import.meta.url)), read(new URL("globals.css", appDir))];
    for (const text of texts) {
      expect(text).not.toContain("\u2014");
      expect(text).not.toContain("\u2013");
    }
  });
});
