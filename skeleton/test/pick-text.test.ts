import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { pickText } from "../src/index.js";

describe("pickText (R1.4)", () => {
  it("returns a plain value as is", () => {
    expect(pickText("Hello", "es")).toBe("Hello");
    expect(pickText(["a", "b"], "es")).toEqual(["a", "b"]);
  });

  it("picks the exact tag", () => {
    expect(pickText({ en: "Hi", es: "Hola", "es-MX": "Qué onda" }, "es-MX")).toBe("Qué onda");
    expect(pickText({ en: "Hi", es: "Hola" }, "es")).toBe("Hola");
  });

  it("matches tags case-insensitively", () => {
    expect(pickText({ "es-mx": "Qué onda", en: "Hi" }, "es-MX")).toBe("Qué onda");
  });

  it("falls back to the same primary language, in both directions", () => {
    expect(pickText({ en: "Hi", es: "Hola" }, "es-MX")).toBe("Hola");
    expect(pickText({ en: "Hi", "es-MX": "Qué onda" }, "es")).toBe("Qué onda");
    expect(pickText({ en: "Hi", "es-MX": "Qué onda" }, "es-ES")).toBe("Qué onda");
  });

  it("falls back to the first entry when no language matches", () => {
    expect(pickText({ nl: "Hallo", en: "Hi" }, "fr")).toBe("Hallo");
  });

  it("works for example lists", () => {
    expect(pickText({ en: ["a"], es: ["b", "c"] }, "es")).toEqual(["b", "c"]);
  });

  it("throws on an empty map (the loader never lets one through)", () => {
    expect(() => pickText({}, "en")).toThrow();
  });

  it("always returns one of the map's entries, and the exact tag when present (property)", () => {
    const tag = fc.constantFrom("en", "es", "nl", "en-US", "es-MX", "nl-BE", "fr");
    fc.assert(
      fc.property(
        fc.dictionary(tag, fc.string({ minLength: 1 }), { minKeys: 1 }),
        tag,
        (map, language) => {
          const picked = pickText(map, language);
          expect(Object.values(map)).toContain(picked);
          if (Object.hasOwn(map, language)) expect(picked).toBe(map[language]);
          const primary = language.split("-")[0];
          const hasPrimary = Object.keys(map).some((k) => k.split("-")[0] === primary);
          if (!hasPrimary) expect(picked).toBe(Object.values(map)[0]);
        },
      ),
    );
  });
});
