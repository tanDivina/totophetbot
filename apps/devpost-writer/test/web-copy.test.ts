import { describe, expect, it } from "vitest";
import { API_ERROR_STATUS, type ApiErrorCode } from "../src/web/api.js";
import { COPY, apiErrorText } from "../src/web/copy.js";
import { FIX_RULE_NOTE, FIX_VALUE_NOTE } from "../src/web/questions.js";

const EM = "\u2014";

/** Every text in COPY, with sample arguments for the ones that are functions. */
function allTexts(): string[] {
  const texts: string[] = [];
  for (const value of Object.values(COPY)) {
    if (typeof value === "string") texts.push(value);
    else if (value.length === 1) {
      // Called with a number or a string, whichever it takes: both are tried.
      for (const arg of [0, 1, 2, "Specs"] as const) {
        try {
          texts.push((value as (a: never) => string)(arg as never));
        } catch {
          // Not this argument type.
        }
      }
    } else {
      texts.push((value as (a: number, b: number) => string)(1, 3));
    }
  }
  return texts;
}

describe("copy rules", () => {
  it("has no em dash in any fixed text of the app", () => {
    const texts = [...allTexts(), FIX_VALUE_NOTE, FIX_RULE_NOTE];
    expect(texts.length).toBeGreaterThan(80);
    for (const text of texts) {
      expect(text, text).not.toContain(EM);
      expect(text, text).not.toContain("\u2013");
    }
  });

  it("has no emoji in any fixed text of the app", () => {
    const emoji = /\p{Extended_Pictographic}/u;
    for (const text of allTexts()) expect(emoji.test(text), text).toBe(false);
  });

  it("explains every error code a route can send, and a lost connection", () => {
    const codes = [...Object.keys(API_ERROR_STATUS), "network"] as ApiErrorCode[];
    for (const code of codes) {
      const text = apiErrorText(code);
      expect(text.length, code).toBeGreaterThan(10);
      expect(text, code).not.toContain(EM);
    }
    expect(apiErrorText("missing-credentials")).toContain("model credentials");
  });

  it("counts in plain words", () => {
    expect(COPY.progress(2, 13)).toBe("2 of 13 required answers");
    expect(COPY.flagsLeft(1)).toBe("1 item still needs a look.");
    expect(COPY.flagsLeft(3)).toBe("3 items still need a look.");
    expect(COPY.exportDraftUse(0)).toContain("confirmed answers");
    expect(COPY.exportDraftUse(1)).toBe("1 section of the Markdown use your draft. The other sections use your confirmed answers.");
  });
});
