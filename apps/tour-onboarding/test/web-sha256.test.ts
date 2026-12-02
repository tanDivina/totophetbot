import { createHash as nodeCreateHash } from "node:crypto";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createHash, sha256Hex } from "../src/web/sha256-shim.js";

// The browser bundle swaps `node:crypto` for this shim, so it must agree with Node everywhere.

const nodeHex = (text: string): string => nodeCreateHash("sha256").update(text).digest("hex");

describe("sha256 shim", () => {
  it("matches the published test vectors", () => {
    expect(sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256Hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")).toBe(
      "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
    );
  });

  it("matches Node on padding boundaries (55, 56, 63, 64, 65 bytes) and long input", () => {
    for (const length of [0, 1, 54, 55, 56, 57, 63, 64, 65, 119, 120, 128, 1000, 10_000]) {
      const text = "a".repeat(length);
      expect(sha256Hex(text), `length ${length}`).toBe(nodeHex(text));
    }
  });

  it("hashes text as UTF-8", () => {
    for (const text of ["señor", "Español", "日本語", "tour: 35 USD por persona", "😀"]) {
      expect(sha256Hex(text)).toBe(nodeHex(text));
    }
  });

  it("matches Node for any string (property)", () => {
    fc.assert(fc.property(fc.string({ maxLength: 300 }), (text) => sha256Hex(text) === nodeHex(text)), {
      numRuns: 200,
    });
    fc.assert(fc.property(fc.string({ unit: "grapheme", maxLength: 100 }), (text) => sha256Hex(text) === nodeHex(text)), {
      numRuns: 100,
    });
  });

  it("has the createHash(...).update(...).digest('hex') shape the skeleton calls", () => {
    expect(createHash("sha256").update("a").update("bc").digest("hex")).toBe(nodeHex("abc"));
  });

  it("refuses anything it does not implement, instead of returning a wrong hash", () => {
    expect(() => createHash("md5")).toThrow();
    expect(() => createHash("sha256").update("x").digest("base64" as "hex")).toThrow();
  });
});
