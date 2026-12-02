import {
  FakeProvider,
  approveSession,
  beginTurn,
  change,
  checkRecord,
  createSession,
  next,
  recordReply,
  resolveConflict,
  type FieldPath,
  type Session,
} from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import { exportJson, exportMarkdown } from "../src/export/index.js";
import { extractReply, extractionPrompt, frameTurn, type FramedPlan } from "../src/prompts/index.js";
import { OPERATOR_VALUES, SOURCE, fullTourValues, schema } from "./helpers/approved.js";

// Fake-provider tests: the scripted model answers, the skeleton extractor checks and applies,
// the skeleton planner picks the next question, and the app prompts frame it. No network.

const ALL: Record<FieldPath, unknown> = { ...OPERATOR_VALUES, ...fullTourValues(0) };

const without = (values: Record<FieldPath, unknown>, ...paths: FieldPath[]): Record<FieldPath, unknown> =>
  Object.fromEntries(Object.entries(values).filter(([path]) => !paths.includes(path)));

/** A session in which the given fields are confirmed and everything else is empty. */
function sessionWith(language: string, values: Record<FieldPath, unknown>): Session {
  let session = createSession(schema, { language });
  for (const [path, value] of Object.entries(values)) session = change(session, path, value, SOURCE);
  return session;
}

const proposal = (p: {
  path: FieldPath;
  value: unknown;
  quote: string;
  certainty?: "stated" | "inferred";
  assumption?: string;
}) => ({ origin: "reply" as const, certainty: "stated" as const, ...p });

const extraction = (over: Record<string, unknown> = {}) => ({
  proposals: [],
  skips: [],
  unclear: [],
  confirms: [],
  ...over,
});

/** One turn of the loop: plan, begin the turn, store the reply, extract with the scripted model. */
async function turn(session: Session, reply: string, toolInput: unknown) {
  const plan = next({ session, schema });
  const asked = plan.step === "ask" ? plan.questions.map((q) => q.path) : [];
  const started = recordReply(beginTurn(session, asked), reply);
  const provider = new FakeProvider([{ toolInput }]);
  const out = await extractReply({ provider, schema, session: started, reply });
  return { ...out, provider, asked, started };
}

function questionsOf(plan: FramedPlan) {
  if (plan.step !== "ask") throw new Error("expected questions, the plan went to approval");
  return plan.questions;
}

const MAX = "/tours/0/maxGroup";
const MIN = "/tours/0/minGroup";
const START = "/tours/0/startTimes";

describe("mixed-language reply (R1.2)", () => {
  it("reads a Spanish reply with English words in it and keeps the quotes as spoken", async () => {
    const session = createSession(schema, { language: "es" });
    const reply =
      "Se llama Sendero Verde Tours. Para reservar, WhatsApp +593 99 000 0000. Hablamos español and English con los huéspedes.";
    const { session: after, result, provider, asked, started } = await turn(
      session,
      reply,
      extraction({
        proposals: [
          proposal({ path: "/operator/businessName", value: "Sendero Verde Tours", quote: "Sendero Verde Tours" }),
          proposal({ path: "/operator/contact", value: "WhatsApp +593 99 000 0000", quote: "WhatsApp +593 99 000 0000" }),
          proposal({ path: "/operator/languagesSpoken", value: ["Spanish", "English"], quote: "español and English" }),
        ],
      }),
    );

    expect(asked).toEqual(["/operator/businessName", "/operator/contact", "/operator/languagesSpoken"]);
    expect(result.rejections).toEqual([]);
    expect(result.accepted.map((a) => a.outcome)).toEqual(["confirmed", "confirmed", "confirmed"]);
    expect(after.fields["/operator/businessName"]).toMatchObject({ status: "confirmed", value: "Sendero Verde Tours" });
    expect(after.fields["/operator/languagesSpoken"]).toMatchObject({
      status: "confirmed",
      value: ["Spanish", "English"],
      source: { kind: "reply", quote: "español and English" },
    });

    // The model was given the Spanish app prompt after the skeleton system text.
    const request = provider.calls[0]?.request;
    expect(request?.system).toContain(extractionPrompt(started, schema));
    expect(request?.system).toContain("El idioma de la entrevista es español.");
    expect(request?.system).not.toContain("The interview language is");
    const message = request && "messages" in request ? request.messages[0]?.content : undefined;
    expect(message).toContain("Language: es");
    expect(message).toContain(reply);
  });

  it("stores days, time and duration in normalized form from an English session with Spanish words", async () => {
    const session = sessionWith("en", without(ALL, "/tours/0/durationMinutes", "/tours/0/days", START));
    const reply = "Salimos los lunes, miércoles and Saturdays a las 6:30 de la mañana. It takes tres horas.";
    const { session: after, result, asked } = await turn(
      session,
      reply,
      extraction({
        proposals: [
          proposal({
            path: "/tours/0/days",
            value: ["monday", "wednesday", "saturday"],
            quote: "lunes, miércoles and Saturdays",
          }),
          proposal({ path: START, value: ["06:30"], quote: "6:30 de la mañana" }),
          proposal({ path: "/tours/0/durationMinutes", value: 180, quote: "tres horas" }),
        ],
      }),
    );

    expect(asked).toEqual(["/tours/0/durationMinutes", "/tours/0/days", START]);
    expect(result.rejections).toEqual([]);
    expect(after.fields["/tours/0/days"]).toMatchObject({
      status: "confirmed",
      value: ["monday", "wednesday", "saturday"],
      source: { quote: "lunes, miércoles and Saturdays" },
    });
    expect(after.fields[START]).toMatchObject({ status: "confirmed", value: ["06:30"] });
    expect(after.fields["/tours/0/durationMinutes"]).toMatchObject({ status: "confirmed", value: 180 });
    expect(checkRecord(after, schema).step).toBe("approval");
  });

  it("rejects values the model left in the person's words and asks again", async () => {
    const session = sessionWith("en", without(ALL, "/tours/0/durationMinutes", "/tours/0/days", START));
    const reply = "Salimos los lunes a las 6:30 de la mañana.";
    const { session: after, result } = await turn(
      session,
      reply,
      extraction({
        proposals: [
          proposal({ path: "/tours/0/days", value: ["lunes"], quote: "lunes" }),
          proposal({ path: START, value: ["6:30 de la mañana"], quote: "6:30 de la mañana" }),
        ],
      }),
    );

    expect(result.rejections.map((r) => r.reason)).toEqual(["invalid-value", "invalid-value"]);
    expect(after.fields["/tours/0/days"]?.status).toBe("empty");
    expect(after.fields[START]?.status).toBe("empty");
    expect(after.invalid).toEqual({ "/tours/0/days": "value", [START]: "value" });

    const questions = questionsOf(frameTurn(after, schema));
    expect(questions.map((q) => [q.path, q.kind])).toEqual([
      ["/tours/0/days", "fix-invalid"],
      [START, "fix-invalid"],
      ["/tours/0/durationMinutes", "ask"],
    ]);
    expect(questions[0]?.text.startsWith("I could not use that answer for days. Please try again.")).toBe(true);
    expect(questions[1]?.text.startsWith("I could not use that answer for start times. Please try again.")).toBe(true);
  });
});

describe("group size: maximum below minimum (R2.3, R3.1)", () => {
  const reply = "Mínimo 6 personas, máximo 4.";
  const base = () => sessionWith("es", without(ALL, MIN, MAX));
  const both = extraction({
    proposals: [
      proposal({ path: MIN, value: 6, quote: "Mínimo 6" }),
      proposal({ path: MAX, value: 4, quote: "máximo 4" }),
    ],
  });

  it("flags the maximum, shows both numbers in Spanish, and accepts a corrected maximum", async () => {
    const { session: after } = await turn(base(), reply, both);
    expect(after.fields[MIN]).toMatchObject({ status: "confirmed", value: 6 });
    expect(after.fields[MAX]).toMatchObject({ status: "confirmed", value: 4 });

    // Each number is fine alone. The record check finds the pair.
    const checked = checkRecord(after, schema);
    expect(checked.step).toBe("interviewing");
    expect(checked.invalid).toEqual({ [MAX]: "rule" });

    const questions = questionsOf(frameTurn(checked, schema));
    expect(questions).toHaveLength(1);
    expect(questions[0]?.kind).toBe("fix-invalid");
    expect(questions[0]?.path).toBe(MAX);
    expect(questions[0]?.text).toBe(
      "El grupo más grande (4 personas) es menor que el grupo más pequeño (6 personas). ¿Cuál número está mal? Dígame los números correctos.",
    );

    // The person corrects the maximum. A correction of a flagged field does not become a conflict.
    const fixed = await turn(checked, "Perdón, el máximo es 10.", extraction({
      proposals: [proposal({ path: MAX, value: 10, quote: "máximo es 10" })],
    }));
    expect(fixed.asked).toEqual([MAX]);
    expect(fixed.result.accepted.map((a) => a.outcome)).toEqual(["confirmed"]);
    expect(fixed.session.fields[MAX]).toMatchObject({ status: "confirmed", value: 10 });

    const ready = checkRecord(fixed.session, schema);
    expect(ready.step).toBe("approval");
    expect(ready.invalid).toEqual({});

    // The skeleton hash approves it and the app export accepts that approval.
    const approved = approveSession(ready, schema, "2026-12-01T00:00:00.000Z");
    const record = JSON.parse(exportJson(approved, schema)) as { tours: { minGroup: number; maxGroup: number }[] };
    expect(record.tours[0]).toMatchObject({ minGroup: 6, maxGroup: 10 });
  });

  it("frames the same case in English", async () => {
    const english = sessionWith("en", without(ALL, MIN, MAX));
    const { session: after } = await turn(english, "Minimum 6 people, maximum 4.", extraction({
      proposals: [
        proposal({ path: MIN, value: 6, quote: "Minimum 6" }),
        proposal({ path: MAX, value: 4, quote: "maximum 4" }),
      ],
    }));
    const questions = questionsOf(frameTurn(checkRecord(after, schema), schema));
    expect(questions[0]?.text).toBe(
      "The largest group (4 people) is smaller than the smallest group (6 people). Which number is wrong? Tell me the right numbers.",
    );
  });

  it("does not approve until the pair is fixed", async () => {
    const { session: after } = await turn(base(), reply, both);
    expect(() => approveSession(checkRecord(after, schema), schema)).toThrow();
  });

  it("changing the minimum instead gives the person a conflict to settle", async () => {
    const { session: after } = await turn(base(), reply, both);
    const checked = checkRecord(after, schema);
    const { session: changed } = await turn(checked, "No, el mínimo es 3.", extraction({
      proposals: [proposal({ path: MIN, value: 3, quote: "mínimo es 3" })],
    }));
    expect(changed.fields[MIN]?.status).toBe("conflict");
    const [first] = questionsOf(frameTurn(changed, schema));
    expect(first?.kind).toBe("resolve-conflict");
    expect(first?.text).toBe(
      "Me dio dos respuestas distintas para grupo mínimo: 6 personas y 3 personas. ¿Cuál es la correcta?",
    );
  });
});

describe("group size: a changed answer is a conflict (R3.1)", () => {
  it("asks which of 8 and 10 is right, and exports whichever the person picks", async () => {
    const session = sessionWith("en", ALL);
    expect(session.fields[MAX]).toMatchObject({ status: "confirmed", value: 8 });

    const { session: after, result } = await turn(
      session,
      "Actually we can take 10 people.",
      extraction({ proposals: [proposal({ path: MAX, value: 10, quote: "we can take 10" })] }),
    );
    expect(result.accepted.map((a) => a.outcome)).toEqual(["conflict"]);
    expect(after.fields[MAX]).toMatchObject({
      status: "conflict",
      kept: { value: 8 },
      incoming: { value: 10 },
    });
    expect(checkRecord(after, schema).step).toBe("interviewing");

    const [question] = questionsOf(frameTurn(after, schema));
    expect(question?.kind).toBe("resolve-conflict");
    expect(question?.path).toBe(MAX);
    expect(question?.text).toBe(
      "You gave me two different answers for largest group: 8 people and 10 people. Which one is right?",
    );

    const chosen = checkRecord(resolveConflict(after, MAX, "incoming"), schema);
    expect(chosen.step).toBe("approval");
    const approved = approveSession(chosen, schema, "2026-12-01T00:00:00.000Z");
    expect(exportMarkdown(approved, schema)).toContain("- Group size: 2 to 10 people");

    const kept = checkRecord(resolveConflict(after, MAX, "kept"), schema);
    expect(exportMarkdown(approveSession(kept, schema, "2026-12-01T00:00:00.000Z"), schema)).toContain(
      "- Group size: 2 to 8 people",
    );
  });

  it("leaves an equal value alone", async () => {
    const session = sessionWith("en", ALL);
    const { session: after, result } = await turn(
      session,
      "Yes, up to 8 people.",
      extraction({ proposals: [proposal({ path: MAX, value: 8, quote: "up to 8" })] }),
    );
    expect(result.accepted.map((a) => a.outcome)).toEqual(["unchanged"]);
    expect(after.fields[MAX]).toMatchObject({ status: "confirmed", value: 8 });
  });
});

describe("vague start time (R3.2)", () => {
  const vague = (quote: string, assumption: string) =>
    extraction({
      proposals: [proposal({ path: START, value: ["06:00"], quote, certainty: "inferred", assumption })],
    });

  it("turns 'early morning' into a proposed concrete time that needs confirmation", async () => {
    const session = sessionWith("en", without(ALL, START));
    const { session: after, result, asked } = await turn(
      session,
      "We usually leave in the early morning.",
      vague("early morning", "early morning read as 06:00"),
    );

    expect(asked).toEqual([START]);
    expect(result.accepted.map((a) => a.outcome)).toEqual(["proposed"]);
    expect(after.fields[START]).toMatchObject({
      status: "proposed",
      value: ["06:00"],
      reason: "inferred",
      assumption: "early morning read as 06:00",
      source: { kind: "reply", quote: "early morning" },
    });

    // Proposed is not confirmed: the record has no time and the session cannot be approved.
    expect(checkRecord(after, schema).step).toBe("interviewing");
    expect(() => approveSession(after, schema)).toThrow();

    const [question] = questionsOf(frameTurn(after, schema));
    expect(question?.kind).toBe("confirm");
    expect(question?.path).toBe(START);
    expect(question?.text).toBe(
      'You said "early morning". I read that as 06:00 for start times. I assumed: early morning read as 06:00. Is that right, or what is the correct value?',
    );
  });

  it("confirms the proposed time when the person says yes", async () => {
    const session = sessionWith("en", without(ALL, START));
    const { session: proposed } = await turn(
      session,
      "We usually leave in the early morning.",
      vague("early morning", "early morning read as 06:00"),
    );

    const { session: after, result, asked } = await turn(
      proposed,
      "Yes, that is right.",
      extraction({ confirms: [START] }),
    );
    expect(asked).toEqual([START]);
    expect(result.confirms).toEqual([START]);
    expect(after.fields[START]).toMatchObject({
      status: "confirmed",
      value: ["06:00"],
      source: { quote: "early morning" },
    });
    expect(checkRecord(after, schema).step).toBe("approval");
  });

  it("takes another time when the person corrects the proposal", async () => {
    const session = sessionWith("en", without(ALL, START));
    const { session: proposed } = await turn(
      session,
      "We usually leave in the early morning.",
      vague("early morning", "early morning read as 06:00"),
    );

    const { session: after } = await turn(
      proposed,
      "No, we leave at 7:00.",
      extraction({ proposals: [proposal({ path: START, value: ["07:00"], quote: "7:00" })] }),
    );
    expect(after.fields[START]).toMatchObject({ status: "confirmed", value: ["07:00"], source: { quote: "7:00" } });
  });

  it("does not confirm on its own when the model proposes and confirms in one reply", async () => {
    const session = sessionWith("en", without(ALL, START));
    const { session: after } = await turn(
      session,
      "We usually leave in the early morning.",
      extraction({
        proposals: [
          proposal({ path: START, value: ["06:00"], quote: "early morning", certainty: "inferred", assumption: "x" }),
        ],
        confirms: [START],
      }),
    );
    expect(after.fields[START]?.status).toBe("proposed");
  });

  it("frames the same case in Spanish", async () => {
    const session = sessionWith("es", without(ALL, START));
    const { session: after } = await turn(
      session,
      "Salimos temprano por la mañana.",
      vague("temprano por la mañana", "temprano por la mañana se entiende como 06:00"),
    );
    const [question] = questionsOf(frameTurn(after, schema));
    expect(question?.kind).toBe("confirm");
    expect(question?.text).toBe(
      'Usted dijo "temprano por la mañana". Lo entendí como 06:00 para horarios de salida. Mi suposición: temprano por la mañana se entiende como 06:00. ¿Es correcto, o cuál es el valor correcto?',
    );
  });
});

describe("policies are never filled by the model (R3.3)", () => {
  it("drops a cancellation policy that is not in the reply and asks for it", async () => {
    const policy = "/tours/0/cancellationPolicy";
    const session = sessionWith("en", without(ALL, policy));
    const { session: after, result } = await turn(
      session,
      "We run this tour every day.",
      extraction({
        proposals: [
          proposal({ path: policy, value: "Free cancellation up to 24 hours before.", quote: "free cancellation up to 24 hours" }),
        ],
      }),
    );
    expect(result.rejections.map((r) => r.reason)).toEqual(["quote-not-found"]);
    expect(after.fields[policy]?.status).toBe("empty");
    const [question] = questionsOf(frameTurn(after, schema));
    expect(question?.path).toBe(policy);
    expect(question?.kind).toBe("ask");
  });

  it("lets the person skip a policy, which then stays out of the record", async () => {
    const policy = "/tours/0/weatherPolicy";
    const session = sessionWith("en", without(ALL, policy));
    const { session: after, result } = await turn(session, "I would rather not say.", extraction({ skips: [policy] }));
    expect(result.skips).toEqual([policy]);
    expect(after.fields[policy]?.status).toBe("skipped");
    const checked = checkRecord(after, schema);
    expect(checked.step).toBe("approval");
    const approved = approveSession(checked, schema, "2026-12-01T00:00:00.000Z");
    expect(exportJson(approved, schema)).not.toContain("weatherPolicy");
  });
});
