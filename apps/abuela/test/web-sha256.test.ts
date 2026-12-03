import { createHash as nodeCreateHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createHash, sha256Hex } from "../src/web/sha256-shim.js";

// The browser bundle swaps `node:crypto` for this shim, so it must agree with Node everywhere.
// This app keeps exactly one property-based test (the card test), so the cases below are fixed.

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
    for (const text of ["señor", "un puñito", "Español", "日本語", "arroz con leche: 6 porciones"]) {
      expect(sha256Hex(text)).toBe(nodeHex(text));
    }
  });

  it("matches Node on a spread of mixed strings", () => {
    const pieces = ["ñ", "á", " ", "\n", "{", "}", "\"", "recipe", "0", "puñito", "\u{1F372}"];
    let seed = 7;
    const next = (): number => {
      seed = (seed * 48271) % 2147483647;
      return seed;
    };
    for (let i = 0; i < 200; i++) {
      let text = "";
      const count = next() % 40;
      for (let j = 0; j < count; j++) text += pieces[next() % pieces.length] ?? "";
      expect(sha256Hex(text), JSON.stringify(text)).toBe(nodeHex(text));
    }
  });

  it("has the createHash(...).update(...).digest('hex') shape the skeleton calls", () => {
    expect(createHash("sha256").update("a").update("bc").digest("hex")).toBe(nodeHex("abc"));
  });

  it("refuses anything it does not implement, instead of returning a wrong hash", () => {
    expect(() => createHash("md5")).toThrow();
    expect(() => createHash("sha256").update("x").digest("base64" as "hex")).toThrow();
  });
});
