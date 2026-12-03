import { describe, expect, it } from "vitest";
import { LABELS, LANGS, labelsFor } from "../src/labels.js";

describe("labels", () => {
  it("has identical keys in English and Spanish", () => {
    expect(Object.keys(LABELS.es).sort()).toEqual(Object.keys(LABELS.en).sort());
  });

  it("has a non-empty string for every key in every language", () => {
    for (const lang of LANGS) {
      for (const [key, value] of Object.entries(labelsFor(lang))) {
        expect(typeof value, `${lang}.${key}`).toBe("string");
        expect(value.trim(), `${lang}.${key}`).not.toBe("");
      }
    }
  });

  it("covers the four required error messages", () => {
    for (const lang of LANGS) {
      const l = labelsFor(lang);
      expect(l.errorProviderNotConfigured).toBeTruthy();
      expect(l.errorAnswerNotSaved).toBeTruthy();
      expect(l.errorApprovalRequired).toBeTruthy();
      expect(l.errorChangedSinceApproval).toBeTruthy();
    }
  });

  it("contains no em dash", () => {
    expect(JSON.stringify(LABELS)).not.toContain("\u2014");
  });
});
