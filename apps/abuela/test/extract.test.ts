import { readFileSync } from "node:fs";
import {
  FakeProvider,
  beginTurn,
  createSession,
  extract,
  loadSchema,
  recordReply,
  type ExtractionResult,
  type FieldPath,
  type Session,
} from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import { EXTRACTION_TEMPLATE_ES, LANGUAGE_NAME_ES } from "../src/prompts/es.js";

// Fake-provider tests: the scripted model answers, the skeleton extractor checks and applies.
// No network and no real model.
const schema = loadSchema(
  JSON.parse(readFileSync(new URL("../schema.json", import.meta.url), "utf8")) as unknown,
);

const NAME: FieldPath = "/recipe/ingredients/0/name";
const AMOUNT: FieldPath = "/recipe/ingredients/0/amount";
const UNIT: FieldPath = "/recipe/ingredients/0/unit";
const WORDS: FieldPath = "/recipe/ingredients/0/original_words";

const extraction = (over: Record<string, unknown> = {}) => ({
  proposals: [],
  skips: [],
  unclear: [],
  confirms: [],
  ...over,
});

// One scripted turn: the planner asks `asked`, the person replies, the fake model answers.
async function turn(
  session: Session,
  asked: FieldPath[],
  reply: string,
  toolInput: unknown,
): Promise<{ session: Session; result: ExtractionResult }> {
  const started = recordReply(beginTurn(session, asked), reply);
  return extract({ provider: new FakeProvider([{ toolInput }]), schema, session: started, reply });
}

describe("vague amount: propose, confirm, reject (R4.2, R4.3, R4.6, R4.7, R4.8, R9.5)", () => {
  const FIELDS = [NAME, AMOUNT, UNIT, WORDS];

  it("keeps the proposal unconfirmed until the person confirms, and keeps original_words", async () => {
    // Turn 1: a vague amount gives original_words as stated and amount and unit as inferred proposals.
    const first = "Le echo arroz, un puñito, y luego la cebolla.";
    let { session } = await turn(createSession(schema, { language: "es" }), FIELDS, first, extraction({
      proposals: [
        { path: WORDS, value: "un puñito", quote: "un puñito", origin: "reply", certainty: "stated" },
        { path: AMOUNT, value: "2", quote: "un puñito", origin: "reply", certainty: "inferred", assumption: "Dos cucharadas." },
        { path: UNIT, value: "cucharadas", quote: "un puñito", origin: "reply", certainty: "inferred" },
      ],
    }));
    expect(session.fields[AMOUNT]).toMatchObject({ status: "proposed", value: "2" });
    expect(session.fields[UNIT]).toMatchObject({ status: "proposed", value: "cucharadas" });

    // Turn 2: a reply that is not a confirmation (nothing extracted). Still proposed (R4.6).
    ({ session } = await turn(session, [AMOUNT, UNIT], "Ay, no sé, hija.", extraction()));
    expect(session.fields[AMOUNT]).toMatchObject({ status: "proposed", value: "2" });
    expect(session.fields[UNIT]).toMatchObject({ status: "proposed", value: "cucharadas" });

    // Turn 3: neither confirmation nor rejection, the model marks the fields unclear. Still proposed (R4.8).
    let result: ExtractionResult;
    ({ session, result } = await turn(session, [AMOUNT, UNIT], "Depende del día.", extraction({ unclear: [AMOUNT, UNIT] })));
    expect(result.unclear).toEqual([AMOUNT, UNIT]);
    expect(result.confirms).toEqual([]);
    expect(session.fields[AMOUNT]).toMatchObject({ status: "proposed", value: "2" });
    expect(session.fields[UNIT]).toMatchObject({ status: "proposed", value: "cucharadas" });

    // Turn 4: the person confirms. amount and unit become confirmed, original_words is untouched (R4.3).
    const wordsBefore = session.fields[WORDS];
    ({ session, result } = await turn(session, [AMOUNT, UNIT], "Sí, eso es.", extraction({ confirms: [AMOUNT, UNIT] })));
    expect(result.confirms).toEqual([AMOUNT, UNIT]);
    expect(session.fields[AMOUNT]).toMatchObject({ status: "confirmed", value: "2" });
    expect(session.fields[UNIT]).toMatchObject({ status: "confirmed", value: "cucharadas" });
    expect(session.fields[WORDS]).toBe(wordsBefore);
    expect(session.fields[WORDS]).toMatchObject({ status: "confirmed", value: "un puñito" });
  });

  it("proposes a new value again as unconfirmed when the person rejects with another amount (R4.7)", async () => {
    let { session } = await turn(createSession(schema, { language: "es" }), FIELDS, "Le echo arroz, un puñito.", extraction({
      proposals: [
        { path: WORDS, value: "un puñito", quote: "un puñito", origin: "reply", certainty: "stated" },
        { path: AMOUNT, value: "2", quote: "un puñito", origin: "reply", certainty: "inferred" },
        { path: UNIT, value: "cucharadas", quote: "un puñito", origin: "reply", certainty: "inferred" },
      ],
    }));

    const reply = "No, más bien una cucharada.";
    let result: ExtractionResult;
    ({ session, result } = await turn(session, [AMOUNT, UNIT], reply, extraction({
      proposals: [
        { path: AMOUNT, value: "1", quote: "una cucharada", origin: "reply", certainty: "inferred" },
        { path: UNIT, value: "cucharada", quote: "una cucharada", origin: "reply", certainty: "inferred" },
      ],
    })));

    expect(result.rejections).toEqual([]);
    expect(result.accepted.map((a) => a.outcome)).toEqual(["proposed", "proposed"]);
    expect(session.fields[AMOUNT]).toMatchObject({ status: "proposed", value: "1" });
    expect(session.fields[UNIT]).toMatchObject({ status: "proposed", value: "cucharada" });
    expect(session.fields[WORDS]).toMatchObject({ status: "confirmed", value: "un puñito" });
  });
});

describe("un puñito (R4.1, R4.5, R9.4)", () => {
  it("stores the exact words and treats the amount as vague", async () => {
    // A fictional Spanish reply. The reply text is the only source of the quote.
    const reply = "Le echo arroz, un puñito, y luego la cebolla.";
    const started = recordReply(
      beginTurn(createSession(schema, { language: "es" }), [NAME, AMOUNT, UNIT, WORDS]),
      reply,
    );
    const provider = new FakeProvider([
      {
        toolInput: extraction({
          proposals: [
            { path: NAME, value: "arroz", quote: "arroz", origin: "reply", certainty: "stated" },
            { path: WORDS, value: "un puñito", quote: "un puñito", origin: "reply", certainty: "stated" },
            {
              path: AMOUNT,
              value: "2",
              quote: "un puñito",
              origin: "reply",
              certainty: "inferred",
              assumption: "Un puñito es más o menos dos cucharadas.",
            },
            { path: UNIT, value: "cucharadas", quote: "un puñito", origin: "reply", certainty: "inferred" },
          ],
        }),
      },
    ]);

    const systemPrompt = EXTRACTION_TEMPLATE_ES.replace("{{language}}", LANGUAGE_NAME_ES).replace(
      "{{fields}}",
      [NAME, AMOUNT, UNIT, WORDS].join("\n"),
    );
    const { session, result } = await extract({ provider, schema, session: started, reply, systemPrompt });

    expect(result.malformed).toBe(false);
    expect(result.rejections).toEqual([]);

    // original_words is exactly "un puñito": same ñ, case and spacing, and not translated.
    const words = session.fields[WORDS];
    expect(words).toMatchObject({ status: "confirmed", value: "un puñito" });
    expect(words && "value" in words ? words.value : undefined).toBe("un puñito");
    expect((words && "value" in words ? String(words.value) : "").normalize("NFC")).toContain("\u00f1");

    // The vague amount is proposed, not confirmed.
    expect(session.fields[AMOUNT]).toMatchObject({ status: "proposed", value: "2" });
    expect(session.fields[UNIT]).toMatchObject({ status: "proposed", value: "cucharadas" });
    expect(result.accepted.filter((a) => a.proposal.path === AMOUNT || a.proposal.path === UNIT).map((a) => a.outcome)).toEqual([
      "proposed",
      "proposed",
    ]);

    // The model got the Spanish prompt, with the person's reply and no outbound network use.
    const request = provider.calls[0]?.request;
    expect(request?.system).toContain("El idioma de la entrevista es español.");
    const message = request && "messages" in request ? request.messages[0]?.content : undefined;
    expect(message).toContain(reply);
  });
});
