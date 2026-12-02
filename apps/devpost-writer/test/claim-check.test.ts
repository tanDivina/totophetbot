import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkClaims } from "../src/story/claim-check.js";

const record = {
  projectName: "Lantern Guide",
  tagline: "A guide for night hikers",
  repoUrl: "https://github.com/example/lantern-guide",
  demoUrl: "https://lantern.example.com/demo",
  teamSize: 3,
  notes: ["Built with 42 trail maps", "Used Kiro for planning"],
};
const sources = [{ text: "README: Lantern Guide supports 7 trails. See docs.example.org/start" }];

const kinds = (draft: string, src: readonly { text: string }[] = sources) =>
  checkClaims(draft, record, src).flags.map((f) => f.kind);

describe("claim check", () => {
  it("passes values found in the record or the sources", () => {
    const draft =
      "Lantern Guide helps night hikers. It has 42 trail maps and 7 trails. " +
      "See https://github.com/example/lantern-guide and docs.example.org/start.";
    const result = checkClaims(draft, record, sources);
    expect(result.flags).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("flags a made-up number", () => {
    const result = checkClaims("Lantern Guide has 9999 users.", record, sources);
    expect(result.ok).toBe(false);
    expect(result.flags.map((f) => f.text)).toContain("9999");
    expect(result.flags.find((f) => f.text === "9999")?.kind).toBe("number");
  });

  it("flags a made-up URL", () => {
    const draft = "Try it at https://made-up.example.net/app today.";
    const flag = checkClaims(draft, record, sources).flags.find((f) => f.kind === "url");
    expect(flag?.text).toBe("https://made-up.example.net/app");
    expect(flag?.location).toBe(draft.indexOf("https"));
  });

  it("treats URLs with another scheme, www or a trailing slash as the same", () => {
    expect(kinds("See http://www.lantern.example.com/demo/ now.")).toEqual([]);
  });

  it("treats thousands commas as the same number", () => {
    const withBig = checkClaims("It has 1,000 users.", { n: "1000" });
    expect(withBig.flags).toEqual([]);
  });

  it("flags a product name that is not in the record or sources", () => {
    const result = checkClaims("We built it on top of Zorbflux.", record, sources);
    expect(result.flags.map((f) => [f.kind, f.text])).toContainEqual(["product-name", "Zorbflux"]);
  });

  it("accepts product names from the record, sources and allow list", () => {
    expect(kinds("It was planned with Kiro.")).toEqual([]);
    expect(checkClaims("We shipped on Devpost.", record, sources).flags).toEqual([]);
    expect(checkClaims("We used Zorbflux.", record, sources, { allow: ["Zorbflux"] }).flags).toEqual([]);
  });

  it("does not flag plain sentence starters", () => {
    expect(checkClaims("The guide works. We love it.", record, sources).flags).toEqual([]);
  });

  it("flags each distinct claim once and orders flags by position", () => {
    const result = checkClaims("It has 500 users and 500 fans, plus 800 more.", record, sources);
    expect(result.flags.map((f) => f.text)).toEqual(["500", "800"]);
  });

  it("flags number words that are not in the record", () => {
    expect(kinds("We had twelve testers.")).toEqual(["number"]);
  });
});

describe("claim check properties", () => {
  it("never flags a number taken from the record", () => {
    fc.assert(
      fc.property(fc.nat({ max: 10_000_000 }), (n) => {
        const result = checkClaims(`It reached ${n} people.`, { stat: `${n} people` });
        expect(result.flags.filter((f) => f.kind === "number")).toEqual([]);
      }),
    );
  });

  it("never flags a URL taken from the record", () => {
    const host = fc.stringMatching(/^[a-z][a-z0-9]{2,10}$/);
    const path = fc.stringMatching(/^[a-z0-9]{1,8}$/);
    fc.assert(
      fc.property(host, path, (h, p) => {
        const url = `https://${h}.com/${p}`;
        const result = checkClaims(`Visit ${url} for more.`, { link: url });
        expect(result.flags.filter((f) => f.kind === "url")).toEqual([]);
      }),
    );
  });

  it("never flags a number taken from the sources", () => {
    fc.assert(
      fc.property(fc.nat({ max: 1_000_000 }), (n) => {
        const result = checkClaims(`Count: ${n}.`, {}, [{ text: `total ${n}` }]);
        expect(result.flags.filter((f) => f.kind === "number")).toEqual([]);
      }),
    );
  });

  it("flags a number that is in neither the record nor the sources", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1000, max: 9_999_999 }), (n) => {
        const result = checkClaims(`It reached ${n} people.`, { stat: "none" });
        expect(result.flags.some((f) => f.kind === "number")).toBe(true);
      }),
    );
  });
});
