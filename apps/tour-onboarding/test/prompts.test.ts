import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  FakeProvider,
  addItem,
  change,
  createSession,
  pickText,
  type Question,
} from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import {
  FIELD_KEYS,
  displayValue,
  extractionPrompt,
  fieldKey,
  fieldName,
  frameQuestion,
  frameTurn,
  withExtractionPrompt,
  type FramedPlan,
} from "../src/prompts/index.js";
import { SOURCE, schema } from "./helpers/approved.js";

const EM_DASH = "\u2014";
const EN_DASH = "\u2013";

function questionsOf(plan: FramedPlan) {
  if (plan.step !== "ask") throw new Error("expected questions, the plan went to approval");
  return plan.questions;
}

describe("field names", () => {
  const infos = schema.fields({ arrays: { "/tours": 2 } });

  it("strips array indexes from a path", () => {
    expect(fieldKey("/tours/12/meetingPoint/place")).toBe("tours/meetingPoint/place");
    expect(fieldKey("/operator/contact")).toBe("operator/contact");
  });

  it("has a name in English and Spanish for every schema field, and no extra ones", () => {
    const keys = new Set(infos.map((info) => fieldKey(info.path)));
    expect([...FIELD_KEYS].sort()).toEqual([...keys].sort());
    for (const info of infos) {
      const en = fieldName(info.path, "en");
      const es = fieldName(info.path, "es");
      expect(en, info.path).not.toBe("");
      expect(es, info.path).not.toBe("");
      expect(es, info.path).not.toBe(en);
    }
  });

  it("shows values the way the person says them", () => {
    expect(displayValue("/tours/0/durationMinutes", 180, "en")).toBe("3 hours");
    expect(displayValue("/tours/0/durationMinutes", 90, "es")).toBe("1 hora y 30 minutos");
    expect(displayValue("/tours/0/days", ["monday", "saturday"], "es")).toBe("lunes, sábado");
    expect(displayValue("/tours/0/maxGroup", 1, "en")).toBe("1 person");
    expect(displayValue("/tours/0/maxGroup", 10, "es")).toBe("10 personas");
    expect(displayValue("/tours/0/startTimes", ["06:00", "14:00"], "en")).toBe("06:00, 14:00");
    expect(displayValue("/tours/0/pricePerPerson", 12.5, "es")).toBe("12,5");
  });
});

describe("question framing through the planner and pickText", () => {
  it("frames the first questions in English from the x-interview hints", () => {
    const session = createSession(schema, { language: "en" });
    const questions = questionsOf(frameTurn(session, schema));
    expect(questions.map((q) => q.path)).toEqual([
      "/operator/businessName",
      "/operator/contact",
      "/operator/languagesSpoken",
    ]);
    expect(questions.every((q) => q.kind === "ask")).toBe(true);
    expect(questions[0]?.text).toBe(
      'What is the name of your business, as guests should see it? For example: "Sendero Verde Tours".',
    );
    expect(questions[1]?.text).toBe(
      'How should guests contact you to book? A WhatsApp number, an email or both. For example: "WhatsApp +593 99 000 0000" or "reservas@example.com".',
    );
  });

  it("frames the same questions in Spanish", () => {
    const session = createSession(schema, { language: "es" });
    const questions = questionsOf(frameTurn(session, schema));
    expect(questions.map((q) => q.path)).toEqual([
      "/operator/businessName",
      "/operator/contact",
      "/operator/languagesSpoken",
    ]);
    expect(questions[0]?.text).toBe(
      '¿Cómo se llama su negocio, tal como lo deben ver los huéspedes? Por ejemplo: "Sendero Verde Tours".',
    );
    expect(questions[2]?.text).toBe(
      '¿Qué idiomas hablan usted o sus guías con los huéspedes? Por ejemplo: "español, inglés".',
    );
  });

  it("reads a regional tag as its primary language", () => {
    const es = questionsOf(frameTurn(createSession(schema, { language: "es" }), schema));
    const ecuador = questionsOf(frameTurn(createSession(schema, { language: "es-EC" }), schema));
    expect(ecuador.map((q) => q.text)).toEqual(es.map((q) => q.text));
  });

  it("uses the schema hint and examples for every field, in both languages", () => {
    for (const language of ["en", "es"] as const) {
      const session = createSession(schema, { language });
      for (const info of schema.fields(session)) {
        const hint = pickText(info.hint.question!, language);
        const question: Question = { path: info.path, kind: "ask", language, hint };
        if (info.hint.examples) question.examples = pickText<string[]>(info.hint.examples, language);
        const text = frameQuestion(question, session);
        expect(text.startsWith(hint), `${language} ${info.path}`).toBe(true);
        if (question.examples) {
          expect(text, `${language} ${info.path}`).toContain(language === "en" ? "For example: " : "Por ejemplo: ");
        } else {
          expect(text, `${language} ${info.path}`).toBe(hint);
        }
      }
    }
  });

  it("marks a question about a later tour with its number and name", () => {
    let session = addItem(createSession(schema, { language: "en" }), schema, "/tours");
    session = change(session, "/tours/1/name", "Coffee farm morning", SOURCE);
    const ask = (path: string): Question => ({ path, kind: "ask", language: "en", hint: "Hint." });
    expect(frameQuestion(ask("/tours/1/pricePerPerson"), session)).toBe("Tour 2 (Coffee farm morning): Hint.");
    expect(frameQuestion(ask("/tours/1/name"), session)).toBe("Tour 2: Hint.");
    const single = createSession(schema, { language: "en" });
    expect(frameQuestion(ask("/tours/0/pricePerPerson"), single)).toBe("Hint.");
  });

  it("frames a value found in a document as something to confirm", () => {
    const question: Question = {
      path: "/tours/0/startTimes",
      kind: "confirm",
      language: "en",
      proposed: {
        value: ["06:00"],
        source: { kind: "document", turn: 0, quote: "opens at dawn" },
        reason: "needs-confirmation",
      },
    };
    expect(frameQuestion(question, createSession(schema, { language: "en" }))).toBe(
      'I found "opens at dawn" in the information you gave me. I read it as 06:00 for start times. Is that right, or what is the correct value?',
    );
    expect(frameQuestion(question, createSession(schema, { language: "es" }))).toBe(
      'Encontré "opens at dawn" en la información que me dio. Lo entendí como 06:00 para horarios de salida. ¿Es correcto, o cuál es el valor correcto?',
    );
  });

  it("falls back to a plain request when a field has no hint", () => {
    const question: Question = { path: "/tours/0/currency", kind: "ask", language: "en" };
    expect(frameQuestion(question, createSession(schema, { language: "en" }))).toBe("Please tell me the currency.");
    expect(frameQuestion(question, createSession(schema, { language: "es" }))).toBe("Por favor, dígame: moneda.");
  });
});

describe("extraction prompt", () => {
  it("is written in English for an English session", () => {
    const prompt = extractionPrompt(createSession(schema, { language: "en" }), schema);
    expect(prompt).toContain("The interview language is English.");
    expect(prompt).toContain("in a mix of both in the same reply");
    expect(prompt).toContain('"early morning" is "06:00"');
    expect(prompt).toContain("Never write a weather, cancellation or children's policy yourself");
    expect(prompt).toContain("- /tours/0/startTimes: Start times (24-hour, HH:MM)");
    expect(prompt).not.toContain("{{");
  });

  it("is written in Spanish for a Spanish session, regional tags included", () => {
    for (const language of ["es", "es-EC"]) {
      const prompt = extractionPrompt(createSession(schema, { language }), schema);
      expect(prompt, language).toContain("El idioma de la entrevista es español.");
      expect(prompt, language).toContain("mezclando los dos en la misma respuesta");
      expect(prompt, language).toContain('"06:00"');
      expect(prompt, language).toContain("Nunca escriba usted una política de mal tiempo, de cancelación o de niños");
      expect(prompt, language).toContain("- /tours/0/startTimes: Start times (24-hour, HH:MM)");
      expect(prompt, language).not.toContain("{{");
    }
  });

  it("names the normalized forms the schema accepts", () => {
    for (const language of ["en", "es"]) {
      const prompt = extractionPrompt(createSession(schema, { language }), schema);
      for (const word of ["HH:MM", "monday", "USD", "durationMinutes", "minGroup", "maxGroup", "certainty"]) {
        expect(prompt, `${language} ${word}`).toContain(word);
      }
    }
  });

  it("records approximate wording as stated and keeps vague for doubt or a range", () => {
    const en = extractionPrompt(createSession(schema, { language: "en" }), schema);
    expect(en).toContain('"About three hours" is 180 and "around 5:30" is "05:30"');
    expect(en).toContain("Record these as stated");
    expect(en).toContain('An answer is vague only when it shows doubt or a range, such as "2 or 3 hours", "I think", "maybe"');
    expect(en).toContain('Use certainty "stated" when the person gave a value, exact or approximate.');
    expect(en).not.toContain('"about two hours" is 120');
    const es = extractionPrompt(createSession(schema, { language: "es" }), schema);
    expect(es).toContain('"Unas tres horas" es 180');
    expect(es).toContain('Una respuesta es vaga solo cuando muestra duda o un rango, como "2 o 3 horas", "creo que", "tal vez"');
    expect(es).not.toContain('"unas dos horas" es 120');
  });

  it("reads a $ price with no other currency named as US dollars, without asking", () => {
    const en = extractionPrompt(createSession(schema, { language: "en" }), schema);
    expect(en).toContain('A price written with "$" and no other currency named is in US dollars.');
    expect(en).toContain('"$35 per person" is pricePerPerson 35 and currency "USD", both stated with the quote "$35". Do not ask which currency.');
    const es = extractionPrompt(createSession(schema, { language: "es" }), schema);
    expect(es).toContain('Un precio escrito con "$" sin nombrar otra moneda está en dólares estadounidenses.');
    expect(es).toContain('currency "USD", ambos "stated" con la cita "$35". No pregunte qué moneda es.');
  });

  it("lists the fields of every tour in the session", () => {
    const session = addItem(createSession(schema, { language: "en" }), schema, "/tours");
    const prompt = extractionPrompt(session, schema);
    expect(prompt).toContain("- /tours/1/maxGroup:");
    expect(prompt).toContain("- /tours/0/maxGroup:");
  });

  it("holds field paths only, never an answer", () => {
    const session = change(
      createSession(schema, { language: "en" }),
      "/operator/businessName",
      "Secret Business Name",
      SOURCE,
    );
    expect(extractionPrompt(session, schema)).not.toContain("Secret Business Name");
  });

  it("uses no em dash and no en dash in the prompt sources", () => {
    const dir = fileURLToPath(new URL("../src/prompts/", import.meta.url));
    const files = readdirSync(dir).filter((name) => name.endsWith(".ts"));
    expect(files.length).toBeGreaterThanOrEqual(5);
    for (const name of files) {
      const text = readFileSync(join(dir, name), "utf8");
      expect(text.includes(EM_DASH), name).toBe(false);
      expect(text.includes(EN_DASH), name).toBe(false);
    }
  });
});

describe("withExtractionPrompt", () => {
  const tool = { name: "record_extraction", description: "d", inputSchema: {} };

  it("adds the app prompt after the skeleton system text on a tool call", async () => {
    const provider = new FakeProvider([{ toolInput: { proposals: [] } }]);
    const wrapped = withExtractionPrompt(provider, "APP PROMPT");
    const result = await wrapped.callTool({ system: "BASE", messages: [], tool });
    expect(result).toEqual({ ok: true, input: { proposals: [] } });
    expect(provider.calls[0]?.request.system).toBe("BASE\n\nAPP PROMPT");
  });

  it("passes a free-text call through unchanged", async () => {
    const provider = new FakeProvider([{ text: "Hola" }]);
    const wrapped = withExtractionPrompt(provider, "APP PROMPT");
    expect(await wrapped.complete({ system: "BASE", messages: [] })).toBe("Hola");
    expect(provider.calls[0]?.request.system).toBe("BASE");
  });
});
