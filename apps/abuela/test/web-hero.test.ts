import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The illustration belongs on the first screen only. These tests read the web skin as text, like
// the other skin tests, because the app has no DOM test setup.

const APP_ROOT = new URL("..", import.meta.url).pathname;
const COMPONENTS = join(APP_ROOT, "app/_components");

function read(path: string): string {
  return readFileSync(join(APP_ROOT, path), "utf8");
}

const components = readdirSync(COMPONENTS).filter((name) => name.endsWith(".tsx"));
const others = components.filter((name) => name !== "Hero.tsx" && name !== "LanguagePick.tsx");

describe("the art files", () => {
  it("ships the still and the loop inside the app", () => {
    expect(existsSync(join(APP_ROOT, "public/art/abuela.webp"))).toBe(true);
    expect(existsSync(join(APP_ROOT, "public/art/abuela-loop.mp4"))).toBe(true);
  });

  it("keeps the loop small enough for a phone on a slow connection", () => {
    expect(statSync(join(APP_ROOT, "public/art/abuela-loop.mp4")).size).toBeLessThan(1024 * 1024);
  });
});

describe("the first screen (language pick)", () => {
  const hero = read("app/_components/Hero.tsx");
  const pick = read("app/_components/LanguagePick.tsx");
  const css = read("app/globals.css");

  it("shows the hero from LanguagePick", () => {
    expect(pick).toMatch(/import \{ Hero \} from "\.\/Hero"/);
    expect(pick).toContain("<Hero />");
  });

  it("uses /art/abuela.webp as the poster of the video and as the still", () => {
    expect(hero).toContain('const STILL = "/art/abuela.webp"');
    expect(hero).toContain("poster={STILL}");
    expect(hero).toContain("src={STILL}");
    expect(hero).toContain('const LOOP = "/art/abuela-loop.mp4"');
  });

  it("makes the video a silent, looping, inline autoplay clip", () => {
    for (const attribute of ["<video", "autoPlay", "muted", "loop", "playsInline"]) {
      expect(hero, attribute).toContain(attribute);
    }
  });

  it("is decorative: hidden from screen readers, empty alt, no caption", () => {
    expect(hero).toContain('aria-hidden="true"');
    expect(hero).toContain('alt=""');
    expect(hero).not.toMatch(/figcaption|<figure|<p[ >]|AI|generated/);
  });

  it("states its size so the page does not shift", () => {
    expect(hero).toMatch(/width=\{1600\}\s+height=\{900\}/);
    expect(hero).toMatch(/width=\{1280\}\s+height=\{720\}/);
    expect(css).toMatch(/\.art-picture\s*\{[^}]*aspect-ratio:\s*16\s*\/\s*9/);
  });

  it("caps the height on phones", () => {
    expect(css).toMatch(/\.art-picture\s*\{[^}]*max-height:\s*30vh/);
    expect(css).toMatch(/@media \(min-width: 41rem\)\s*\{\s*\.art-picture\s*\{[^}]*max-height:\s*none/);
  });

  it("shows only the still when the person asks for reduced motion", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.art-video\s*\{[^}]*display:\s*none/);
    expect(hero).toContain("(prefers-reduced-motion: reduce)");
    // The loop is only added after that check, so a reduced-motion visitor never loads it.
    expect(hero).toMatch(/useState\(false\)/);
    expect(hero).toMatch(/\{playLoop \? \(\s*<video/);
  });

  it("draws the torn frame with CSS only", () => {
    expect(css).toMatch(/\.art-paper\s*\{[^}]*clip-path:\s*var\(--art-out\)/);
    expect(css).toMatch(/\.art-picture\s*\{[^}]*clip-path:\s*var\(--art-in\)/);
  });
});

describe("the other screens", () => {
  it("does not show the illustration in the interview, the review or any other component", () => {
    expect(others.length).toBeGreaterThan(0);
    for (const name of others) {
      const text = read(`app/_components/${name}`);
      expect(text, name).not.toContain("<video");
      expect(text, name).not.toContain("/art/");
      expect(text, name).not.toMatch(/\bHero\b/);
    }
  });

  it("has an interview screen that does not include the video", () => {
    const interview = read("app/_components/Interview.tsx");
    expect(interview).not.toContain("<video");
    expect(interview).not.toContain("abuela.webp");
    expect(interview).not.toContain("abuela.mp4");
  });

  it("renders the hero only from LanguagePick, which App shows when there is no session", () => {
    const app = read("app/_components/App.tsx");
    expect(app).not.toMatch(/\bHero\b/);
    expect(app).not.toContain("<video");
    expect(app).toMatch(/!session \|\| !prompt\)\s*\{\s*content = <LanguagePick/);
    const viaImport = components.filter((name) => /from "\.\/Hero"/.test(read(`app/_components/${name}`)));
    expect(viaImport).toEqual(["LanguagePick.tsx"]);
  });
});
