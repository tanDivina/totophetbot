import { describe, expect, it } from "vitest";
import { isStrictCompatible } from "../src/providers/anthropic.js";
import { RECORD_EXTRACTION_INPUT_SCHEMA } from "../src/extract/tool.js";

describe("isStrictCompatible", () => {
  it("accepts the skeleton's record_extraction schema", () => {
    expect(isStrictCompatible(RECORD_EXTRACTION_INPUT_SCHEMA)).toBe(true);
  });
  it("rejects an object without additionalProperties: false", () => {
    expect(isStrictCompatible({ type: "object", properties: { a: { type: "string" } }, required: ["a"] })).toBe(false);
  });
  it("allows optional properties", () => {
    expect(
      isStrictCompatible({ type: "object", additionalProperties: false, properties: { a: { type: "string" } }, required: [] }),
    ).toBe(true);
  });
  it("checks nested array items", () => {
    const inner = { type: "object", properties: { b: { type: "number" } }, required: ["b"] };
    const outer = { type: "object", additionalProperties: false, properties: { list: { type: "array", items: inner } }, required: ["list"] };
    expect(isStrictCompatible(outer)).toBe(false);
    expect(isStrictCompatible({ ...outer, properties: { list: { type: "array", items: { ...inner, additionalProperties: false } } } })).toBe(true);
  });
});
