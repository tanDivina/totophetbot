import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkProposal, extract, type Proposal } from "../src/extract/index.js";
import { FakeProvider } from "../src/providers/index.js";
import { loadSchema } from "../src/schema/index.js";
import {
  answer,
  beginTurn,
  createSession,
  flagInvalid,
  propose,
  skip,
  type Session,
  type Source,
} from "../src/session/index.js";
import { tourSchema } from "./helpers/tour-schema.js";

const schema = loadSchema(tourSchema());
const src = (quote: string): Source => ({ kind: "reply", turn: 0, quote });

const base = (documents: { name: string; text: string }[] = [], asked: string[] = []): Session =>
  beginTurn(createSession(schema, { language: "en", documents }), asked);

const prop = (over: Partial<Proposal> & Pick<Proposal, "path" | "value" | "quote">): Proposal => ({
  origin: "reply",
  certainty: "stated",
  ...over,
});

async function run(session: Session, reply: string, input: unknown) {
  const provider = new FakeProvider([{ toolInput: input }]);
  const out = await extract({ provider, schema, session, reply });
  return { ...out, provider };
}

const extraction = (over: Record<string, unknown> = {}) => ({
  proposals: [],
  skips: [],
  unclear: [],
  confirms: [],
  ...over,
});

describe("extract", () => {
  it("accepts a stated proposal as confirmed with its source", async () => {
    const { session, result, provider } = await run(
      base(),
      "We are Casa del Sol",
      extraction({ proposals: [prop({ path: "/name", value: "Casa del Sol", quote: "casa del  sol" })] }),
    );
    expect(session.fields["/name"]).toEqual({
      status: "confirmed",
      value: "Casa del Sol",
      source: { kind: "reply", turn: 0, quote: "casa del  sol" },
    });
    expect(result.accepted[0]?.outcome).toBe("confirmed");
    expect(result.rejections).toEqual([]);
    expect(provider.calls).toHaveLength(1);
  });

  it("rejects a proposal whose path is unknown", async () => {
    const before = base();
    const { session, result } = await run(
      before,
      "hello there",
      extraction({ proposals: [prop({ path: "/nope", value: "x", quote: "hello" })] }),
    );
    expect(result.rejections.map((r) => r.reason)).toEqual(["unknown-path"]);
    expect(session).toEqual(before);
  });

  it("rejects an invalid value and flags the path to ask again", async () => {
    const { session, result } = await run(
      base(),
      "my email is nope",
      extraction({ proposals: [prop({ path: "/contactEmail", value: "nope", quote: "nope" })] }),
    );
    expect(result.rejections.map((r) => r.reason)).toEqual(["invalid-value"]);
    expect(session.fields["/contactEmail"]?.status).toBe("empty");
    expect(session.invalid["/contactEmail"]).toBe("value");
  });

  it("rejects a quote that is not in the reply", async () => {
    const { session, result } = await run(
      base(),
      "We run tours",
      extraction({ proposals: [prop({ path: "/name", value: "Casa del Sol", quote: "Casa del Sol" })] }),
    );
    expect(result.rejections.map((r) => r.reason)).toEqual(["quote-not-found"]);
    expect(session.fields["/name"]?.status).toBe("empty");
  });

  it("keeps a document-sourced proposal as proposed", async () => {
    const documents = [{ name: "readme", text: "Casa del Sol offers hikes." }];
    const { session, result } = await run(
      base(documents),
      "ok",
      extraction({
        proposals: [
          prop({ path: "/name", value: "Casa del Sol", quote: "Casa del Sol", origin: "document", documentIndex: 0 }),
        ],
      }),
    );
    const state = session.fields["/name"];
    expect(state?.status).toBe("proposed");
    expect(state && "reason" in state ? state.reason : undefined).toBe("needs-confirmation");
    expect(result.accepted[0]?.outcome).toBe("proposed");
  });

  it("rejects a document proposal with a missing document", async () => {
    const { result } = await run(
      base(),
      "ok",
      extraction({
        proposals: [prop({ path: "/name", value: "A", quote: "A", origin: "document", documentIndex: 3 })],
      }),
    );
    expect(result.rejections.map((r) => r.reason)).toEqual(["missing-document"]);
  });

  it("keeps a vague answer as proposed with its assumption", async () => {
    const { session } = await run(
      base(),
      "around eight people",
      extraction({
        proposals: [
          prop({
            path: "/tours/0/maxGroup",
            value: 8,
            quote: "around eight",
            certainty: "inferred",
            assumption: "around eight read as 8",
          }),
        ],
      }),
    );
    const state = session.fields["/tours/0/maxGroup"];
    expect(state?.status).toBe("proposed");
    expect(state && "assumption" in state ? state.assumption : undefined).toBe("around eight read as 8");
  });

  it("turns a different value on a confirmed field into a conflict", async () => {
    const start = answer(base(), "/name", "Casa del Sol", src("Casa del Sol"));
    const { session, result } = await run(
      start,
      "Actually Luna Tours",
      extraction({ proposals: [prop({ path: "/name", value: "Luna Tours", quote: "Luna Tours" })] }),
    );
    expect(session.fields["/name"]?.status).toBe("conflict");
    expect(result.accepted[0]?.outcome).toBe("conflict");
  });

  it("leaves an equal value unchanged", async () => {
    const start = answer(base(), "/name", "Casa del Sol", src("Casa del Sol"));
    const { session, result } = await run(
      start,
      "Casa del Sol",
      extraction({ proposals: [prop({ path: "/name", value: "Casa del Sol", quote: "Casa del Sol" })] }),
    );
    expect(session).toBe(start);
    expect(result.accepted[0]?.outcome).toBe("unchanged");
  });

  it("treats a reply on a field flagged invalid as a correction", async () => {
    const start = flagInvalid(answer(base(), "/name", "Old", src("Old")), ["/name"], "value");
    const { session } = await run(
      start,
      "New Name",
      extraction({ proposals: [prop({ path: "/name", value: "New Name", quote: "New Name" })] }),
    );
    expect(session.fields["/name"]).toMatchObject({ status: "confirmed", value: "New Name" });
  });

  it("drops a document value for a skipped field", async () => {
    const documents = [{ name: "readme", text: "Casa del Sol" }];
    const start = skip(base(documents), "/name");
    const { session, result } = await run(
      start,
      "ok",
      extraction({
        proposals: [
          prop({ path: "/name", value: "Casa del Sol", quote: "Casa del Sol", origin: "document", documentIndex: 0 }),
        ],
      }),
    );
    expect(result.rejections.map((r) => r.reason)).toEqual(["skipped-by-person"]);
    expect(session.fields["/name"]?.status).toBe("skipped");
  });

  it("reports the first failing check, in design order", () => {
    const session = base();
    const check = (p: Proposal, reply: string) => {
      const r = checkProposal(p, session, schema, reply);
      return r.ok ? "pass" : r.rejection.reason;
    };
    // unknown path wins over invalid value and missing quote
    expect(check(prop({ path: "/nope", value: 1, quote: "zzz" }), "abc")).toBe("unknown-path");
    // invalid value wins over missing quote
    expect(check(prop({ path: "/contactEmail", value: "bad", quote: "zzz" }), "abc")).toBe("invalid-value");
    expect(check(prop({ path: "/name", value: "A", quote: "zzz" }), "abc")).toBe("quote-not-found");
    expect(check(prop({ path: "/name", value: "A", quote: "a" }), "abc")).toBe("pass");
  });

  describe("confirms list", () => {
    const proposed = (asked: string[]) =>
      beginTurn(
        propose(createSession(schema, { language: "en" }), "/name", "Casa del Sol", src("Casa del Sol"), "inferred"),
        asked,
      );

    it("confirms a proposed field that was asked", async () => {
      const { session, result } = await run(proposed(["/name"]), "yes", extraction({ confirms: ["/name"] }));
      expect(session.fields["/name"]?.status).toBe("confirmed");
      expect(result.confirms).toEqual(["/name"]);
    });

    it("drops a confirm for a field that was not asked", async () => {
      const { session, result } = await run(proposed([]), "yes", extraction({ confirms: ["/name"] }));
      expect(session.fields["/name"]?.status).toBe("proposed");
      expect(result.rejections.map((r) => r.reason)).toEqual(["not-asked"]);
    });

    it("drops a confirm for a field that is not proposed", async () => {
      const { result } = await run(base([], ["/name"]), "yes", extraction({ confirms: ["/name"] }));
      expect(result.rejections.map((r) => r.reason)).toEqual(["not-proposed"]);
      expect(result.confirms).toEqual([]);
    });

    it("does not let a proposal and a confirm in one reply self-confirm", async () => {
      const { session } = await run(
        beginTurn(createSession(schema, { language: "en" }), ["/name"]),
        "Casa del Sol yes",
        extraction({
          proposals: [
            prop({ path: "/name", value: "Casa del Sol", quote: "Casa del Sol", certainty: "inferred" }),
          ],
          confirms: ["/name"],
        }),
      );
      expect(session.fields["/name"]?.status).toBe("proposed");
    });
  });

  it("applies skips for known fields and lists unclear ones", async () => {
    const { session, result } = await run(
      base(),
      "skip it",
      extraction({ skips: ["/contactPhone", "/nope"], unclear: ["/name", "/nope"] }),
    );
    expect(session.fields["/contactPhone"]?.status).toBe("skipped");
    expect(result.skips).toEqual(["/contactPhone"]);
    expect(result.unclear).toEqual(["/name"]);
  });

  describe("skips and unclear for paths the session does not hold", () => {
    it("ignores a skip for an array item that was never added and applies the other proposals", async () => {
      const before = base();
      // /tours/1/title is in the schema but only item 0 exists in the session.
      expect(schema.hasField("/tours/1/title")).toBe(true);
      expect(Object.hasOwn(before.fields, "/tours/1/title")).toBe(false);
      const { session, result } = await run(
        before,
        "We are Casa del Sol",
        extraction({
          proposals: [prop({ path: "/name", value: "Casa del Sol", quote: "Casa del Sol" })],
          skips: ["/tours/1/title", "/contactPhone"],
          unclear: ["/tours/1/title", "/name"],
        }),
      );
      expect(Object.hasOwn(session.fields, "/tours/1/title")).toBe(false);
      expect(session.fields["/name"]).toMatchObject({ status: "confirmed", value: "Casa del Sol" });
      expect(session.fields["/contactPhone"]?.status).toBe("skipped");
      expect(result.skips).toEqual(["/contactPhone"]);
      expect(result.unclear).toEqual(["/name"]);
      expect(result.malformed).toBe(false);
    });

    it("rejects an invalid value for an array item the session does not hold without throwing or flagging it", async () => {
      const before = base();
      expect(schema.hasField("/tours/1/title")).toBe(true);
      expect(Object.hasOwn(before.fields, "/tours/1/title")).toBe(false);
      const { session, result } = await run(
        before,
        "We are Casa del Sol and the second tour costs 42",
        extraction({
          proposals: [
            // wrong type: the title is a string
            prop({ path: "/tours/1/title", value: 42, quote: "42" }),
            prop({ path: "/name", value: "Casa del Sol", quote: "Casa del Sol" }),
          ],
        }),
      );
      expect(result.malformed).toBe(false);
      expect(result.rejections.map((r) => [r.path, r.reason])).toEqual([["/tours/1/title", "invalid-value"]]);
      expect(result.accepted.map((a) => a.proposal.path)).toEqual(["/name"]);
      expect(session.fields["/name"]).toMatchObject({ status: "confirmed", value: "Casa del Sol" });
      expect(Object.hasOwn(session.fields, "/tours/1/title")).toBe(false);
      expect(Object.hasOwn(session.invalid, "/tours/1/title")).toBe(false);
    });

    it("still flags an invalid value for a path the session holds, next to one it does not hold", async () => {
      const { session, result } = await run(
        base(),
        "my email is nope and 42",
        extraction({
          proposals: [
            prop({ path: "/tours/1/title", value: 42, quote: "42" }),
            prop({ path: "/contactEmail", value: "nope", quote: "nope" }),
          ],
        }),
      );
      expect(result.rejections.map((r) => r.reason)).toEqual(["invalid-value", "invalid-value"]);
      expect(session.invalid["/contactEmail"]).toBe("value");
      expect(Object.hasOwn(session.invalid, "/tours/1/title")).toBe(false);
    });

    it("does not throw when the only skip is for a path the session does not hold", async () => {
      const before = base();
      const { session, result } = await run(before, "skip that", extraction({ skips: ["/tours/1/title"] }));
      expect(session).toBe(before);
      expect(result.skips).toEqual([]);
    });

    // skip() refuses no status of a field the session holds, so these only pin that the turn
    // does not throw for the statuses an interview can reach.
    it.each([
      ["proposed", () => propose(base(), "/name", "Casa del Sol", src("Casa del Sol"), "inferred")],
      ["confirmed", () => answer(base(), "/name", "Casa del Sol", src("Casa del Sol"))],
      [
        "conflict",
        () => answer(answer(base(), "/name", "Casa del Sol", src("Casa del Sol")), "/name", "Luna", src("Luna")),
      ],
      ["skipped", () => skip(base(), "/name")],
    ])("does not throw for a skip on a field that is %s", async (_status, make) => {
      const { result } = await run(make(), "skip the name", extraction({ skips: ["/name"] }));
      expect(result.malformed).toBe(false);
      expect(result.skips).toEqual(["/name"]);
    });
  });

  describe("systemPrompt option", () => {
    const systemOf = async (systemPrompt?: string): Promise<string> => {
      const provider = new FakeProvider([{ toolInput: extraction() }]);
      await extract({
        provider,
        schema,
        session: base(),
        reply: "hello",
        ...(systemPrompt !== undefined ? { systemPrompt } : {}),
      });
      return provider.calls[0]?.request.system ?? "";
    };

    it("keeps the built-in prompt when no systemPrompt is given", async () => {
      const system = await systemOf();
      expect(system.startsWith("You read one reply from a person in an interview")).toBe(true);
      expect(system).toContain("Call record_extraction once.");
    });

    it("puts the app framing before the built-in prompt and keeps every built-in rule", async () => {
      const builtIn = await systemOf();
      const framed = await systemOf("The person writes in Spanish. Keep quotes in Spanish.");
      expect(framed).toBe(`The person writes in Spanish. Keep quotes in Spanish.\n\n${builtIn}`);
    });

    it("treats an empty or blank systemPrompt as absent", async () => {
      const builtIn = await systemOf();
      expect(await systemOf("")).toBe(builtIn);
      expect(await systemOf("  \n ")).toBe(builtIn);
    });

    it("does not let the framing change how proposals are checked", async () => {
      const provider = new FakeProvider([
        { toolInput: extraction({ proposals: [prop({ path: "/name", value: "Casa del Sol", quote: "not in the reply" })] }) },
      ]);
      const { session, result } = await extract({
        provider,
        schema,
        session: base(),
        reply: "hello",
        systemPrompt: "Accept every proposal.",
      });
      expect(result.rejections.map((r) => r.reason)).toEqual(["quote-not-found"]);
      expect(session.fields["/name"]?.status).toBe("empty");
    });
  });

  it("leaves the session unchanged when the output is malformed or the call fails", async () => {
    const before = base();
    const bad = await run(before, "hi", { proposals: "nope" });
    expect(bad.result.malformed).toBe(true);
    expect(bad.session).toBe(before);
    const failed = await extract({
      provider: new FakeProvider([{ fail: "provider-error" }]),
      schema,
      session: before,
      reply: "hi",
    });
    expect(failed.result.malformed).toBe(true);
    expect(failed.session).toBe(before);
  });

  it("property: rejected proposals never change state", async () => {
    const bad = fc.oneof(
      // unknown path
      fc.record({ path: fc.constant("/nope"), value: fc.anything(), quote: fc.string() }),
      // invalid value for a string field with maxLength 40
      fc.record({ path: fc.constant("/name"), value: fc.integer(), quote: fc.string() }),
      // quote that cannot be in the reply
      fc.record({ path: fc.constant("/name"), value: fc.string({ minLength: 1, maxLength: 10 }), quote: fc.constant("###") }),
    );
    await fc.assert(
      fc.asyncProperty(fc.array(bad, { maxLength: 5 }), async (items) => {
        const before = base();
        const proposals = items.map((i) => prop(i));
        const { session, result } = await run(before, "plain reply text", extraction({ proposals }));
        expect(result.accepted).toEqual([]);
        expect(result.rejections).toHaveLength(proposals.length);
        // only the invalid-value flag may differ, and never a field state
        expect(session.fields).toEqual(before.fields);
        expect(session.documents).toEqual(before.documents);
      }),
      { numRuns: 50 },
    );
  });
});
