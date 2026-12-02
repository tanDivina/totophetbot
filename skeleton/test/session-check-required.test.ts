import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadSchema } from "../src/schema/index.js";
import { answer, checkRecord, createSession, type Source } from "../src/session/index.js";

const src = (quote: string): Source => ({ kind: "reply", turn: 0, quote });

const tourOnboardingFile = fileURLToPath(new URL("../../apps/tour-onboarding/schema.json", import.meta.url));
const tourOnboarding = loadSchema(JSON.parse(readFileSync(tourOnboardingFile, "utf8")));

describe("checkRecord: a missing required field is not an invalid field", () => {
  it("flags nothing when only /operator/businessName is answered in the tour-onboarding schema", () => {
    let s = createSession(tourOnboarding, { language: "en" });
    s = answer(s, "/operator/businessName", "Sendero Verde Tours", src("Sendero Verde Tours"));

    const checked = checkRecord(s, tourOnboarding);
    expect(checked.invalid).toEqual({});
    expect(checked.step).toBe("interviewing");
    expect(checked.fields["/operator/contact"]).toEqual({ status: "empty" });
    expect(checked.fields["/operator/languagesSpoken"]).toEqual({ status: "empty" });
    expect(checked.fields["/operator/paymentMethods"]).toEqual({ status: "empty" });
  });

  it("still flags an empty field that a dependentRequired rule names", () => {
    const schema = loadSchema({
      type: "object",
      required: ["name"],
      properties: {
        name: { type: "string" },
        phone: { type: "string" },
        email: { type: "string" },
      },
      dependentRequired: { phone: ["email"] },
    });
    let s = createSession(schema, { language: "en" });
    s = answer(s, "/name", "Casa del Sol", src("Casa del Sol"));
    s = answer(s, "/phone", "123", src("123"));

    const checked = checkRecord(s, schema);
    expect(checked.invalid["/email"]).toBe("rule");
    expect(checked.step).toBe("interviewing");
  });

  it("still flags a required empty field when a dependentRequired rule names it too", () => {
    const schema = loadSchema({
      type: "object",
      required: ["phone", "email"],
      properties: {
        phone: { type: "string" },
        email: { type: "string" },
      },
      dependentRequired: { phone: ["email"] },
    });
    let s = createSession(schema, { language: "en" });
    s = answer(s, "/phone", "123", src("123"));

    const checked = checkRecord(s, schema);
    expect(checked.invalid["/email"]).toBe("rule");
  });

  it("still flags the missing required child of an optional object once a sibling is answered", () => {
    const schema = loadSchema({
      type: "object",
      required: ["name"],
      properties: {
        name: { type: "string" },
        address: {
          type: "object",
          required: ["street", "city"],
          properties: {
            street: { type: "string" },
            city: { type: "string" },
          },
        },
      },
    });
    const info = schema.fields({ arrays: {} });
    expect(info.find((f) => f.path === "/address/city")?.required).toBe(false);

    let s = createSession(schema, { language: "en" });
    s = answer(s, "/name", "Casa del Sol", src("Casa del Sol"));
    s = answer(s, "/address/street", "Calle 1", src("Calle 1"));

    const checked = checkRecord(s, schema);
    expect(checked.invalid).toEqual({ "/address/city": "rule" });
    expect(checked.step).toBe("interviewing");
  });
});
