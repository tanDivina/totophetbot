import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { MAX_NEW_ITEMS_PER_ARRAY, extract, type Proposal } from "../src/extract/index.js";
import { FakeProvider } from "../src/providers/index.js";
import { loadSchema, type LoadedSchema } from "../src/schema/index.js";
import { addItem, beginTurn, createSession, type Session } from "../src/session/index.js";
import { tourSchema } from "./helpers/tour-schema.js";

// Several items named in one reply: the extractor adds the array items the proposals need, as one
// contiguous run, then applies the proposals through every check as usual.

const tours = loadSchema(tourSchema());

/** An abuela-like schema: a recipe with an array of ingredients. */
const recipe = loadSchema({
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://example.test/recipe-items.schema.json",
  type: "object",
  required: ["recipe"],
  properties: {
    recipe: {
      type: "object",
      required: ["dishName", "ingredients"],
      properties: {
        dishName: { type: "string", minLength: 1 },
        ingredients: {
          type: "array",
          minItems: 1,
          items: {
            type: "object",
            required: ["name"],
            properties: {
              name: { type: "string", minLength: 1 },
              amount: { type: "string" },
              unit: { type: "string", enum: ["cup", "liter", "pinch", "sprig"] },
              original_words: { type: "string" },
            },
          },
        },
      },
    },
  },
});

/** Plots with harvest lines inside each plot: an array of objects nested in an array of objects. */
const farm = loadSchema({
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://example.test/farm-items.schema.json",
  type: "object",
  required: ["plots"],
  properties: {
    plots: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: ["name", "harvest"],
        properties: {
          name: { type: "string", minLength: 1 },
          harvest: {
            type: "array",
            items: {
              type: "object",
              required: ["crop"],
              properties: {
                crop: { type: "string", minLength: 1 },
                amount: { type: "number", minimum: 0 },
              },
            },
          },
        },
      },
    },
  },
});

const ING = "/recipe/ingredients";

const prop = (over: Partial<Proposal> & Pick<Proposal, "path" | "value" | "quote">): Proposal => ({
  origin: "reply",
  certainty: "stated",
  ...over,
});

const fresh = (schema: LoadedSchema, documents: { name: string; text: string }[] = []): Session =>
  beginTurn(createSession(schema, { language: "es", documents }), []);

async function run(schema: LoadedSchema, session: Session, reply: string, proposals: Proposal[]) {
  const provider = new FakeProvider([{ toolInput: { proposals, skips: [], unclear: [], confirms: [] } }]);
  return extract({ provider, schema, session, reply });
}

const status = (s: Session, path: string): string | undefined => s.fields[path]?.status;
const reasons = (rejections: { path: string; reason: string }[]) => rejections.map((r) => [r.path, r.reason]);

describe("extract: several array items in one reply", () => {
  const REPLY = "una taza de arroz, un litro de leche, una ramita de canela y un puñito de sal";

  it("adds an item for each ingredient named and stores its fields with the right statuses", async () => {
    const { session, result } = await run(recipe, fresh(recipe), REPLY, [
      prop({ path: `${ING}/0/name`, value: "arroz", quote: "arroz" }),
      prop({ path: `${ING}/0/original_words`, value: "una taza", quote: "una taza" }),
      prop({ path: `${ING}/1/name`, value: "leche", quote: "leche" }),
      prop({ path: `${ING}/1/unit`, value: "liter", quote: "un litro" }),
      prop({ path: `${ING}/2/name`, value: "canela", quote: "canela" }),
      prop({
        path: `${ING}/2/amount`,
        value: "1",
        quote: "una ramita",
        certainty: "inferred",
        assumption: "una ramita read as 1 sprig",
      }),
      prop({ path: `${ING}/3/name`, value: "sal", quote: "sal" }),
      prop({
        path: `${ING}/3/unit`,
        value: "pinch",
        quote: "un puñito",
        certainty: "inferred",
        assumption: "un puñito read as a pinch",
      }),
    ]);

    expect(session.arrays).toEqual({ [ING]: 4 });
    expect(result.rejections).toEqual([]);
    expect(result.accepted).toHaveLength(8);

    // stated: confirmed, with the quote as source
    for (const [path, value] of [
      [`${ING}/0/name`, "arroz"],
      [`${ING}/0/original_words`, "una taza"],
      [`${ING}/1/name`, "leche"],
      [`${ING}/1/unit`, "liter"],
      [`${ING}/2/name`, "canela"],
      [`${ING}/3/name`, "sal"],
    ] as const) {
      expect(session.fields[path]).toMatchObject({ status: "confirmed", value, source: { kind: "reply" } });
    }
    // vague: proposed, with the assumption kept for the person to confirm
    expect(session.fields[`${ING}/2/amount`]).toMatchObject({
      status: "proposed",
      value: "1",
      reason: "inferred",
      assumption: "una ramita read as 1 sprig",
    });
    expect(session.fields[`${ING}/3/unit`]).toMatchObject({ status: "proposed", value: "pinch", reason: "inferred" });
    // every field of every new item is held, and what nobody mentioned stays empty
    expect(status(session, `${ING}/3/amount`)).toBe("empty");
    expect(status(session, `${ING}/1/original_words`)).toBe("empty");
    // no item beyond the fourth
    expect(Object.hasOwn(session.fields, `${ING}/4/name`)).toBe(false);
  });

  it("adds tours of the tour schema the same way", async () => {
    const { session, result } = await run(tours, fresh(tours), "Sunrise hike, Coffee farm and Night walk", [
      prop({ path: "/tours/0/title", value: "Sunrise hike", quote: "Sunrise hike" }),
      prop({ path: "/tours/1/title", value: "Coffee farm", quote: "Coffee farm" }),
      prop({ path: "/tours/2/title", value: "Night walk", quote: "Night walk" }),
    ]);
    expect(session.arrays).toEqual({ "/tours": 3 });
    expect(result.rejections).toEqual([]);
    expect(session.fields["/tours/2/title"]).toMatchObject({ status: "confirmed", value: "Night walk" });
    expect(status(session, "/tours/2/maxGroup")).toBe("empty");
  });

  it("still runs every check on the fields of a new item", async () => {
    const { session, result } = await run(tours, fresh(tours), "Sunrise hike, Coffee farm for many people", [
      prop({ path: "/tours/1/title", value: "Coffee farm", quote: "Coffee farm" }),
      // an invalid value for a field of the item the valid proposal just made exist
      prop({ path: "/tours/1/minGroup", value: "many", quote: "many people" }),
      // a quote that is not in the reply
      prop({ path: "/tours/1/price", value: 40, quote: "forty dollars" }),
    ]);
    expect(session.arrays).toEqual({ "/tours": 2 });
    expect(reasons(result.rejections)).toEqual([
      ["/tours/1/minGroup", "invalid-value"],
      ["/tours/1/price", "quote-not-found"],
    ]);
    expect(status(session, "/tours/1/title")).toBe("confirmed");
    expect(status(session, "/tours/1/minGroup")).toBe("empty");
    expect(session.invalid["/tours/1/minGroup"]).toBe("value");
    expect(status(session, "/tours/1/price")).toBe("empty");
  });

  it("keeps a document value for a new item as proposed", async () => {
    const documents = [{ name: "notes", text: "Tours: Sunrise hike, Coffee farm" }];
    const { session } = await run(tours, fresh(tours, documents), "ok", [
      prop({
        path: "/tours/1/title",
        value: "Coffee farm",
        quote: "Coffee farm",
        origin: "document",
        documentIndex: 0,
      }),
    ]);
    expect(session.arrays).toEqual({ "/tours": 2 });
    expect(session.fields["/tours/1/title"]).toMatchObject({ status: "proposed", reason: "needs-confirmation" });
  });

  it("adds no item for a proposal that fails a check", async () => {
    const before = fresh(tours);
    const { session, result } = await run(tours, before, "Sunrise hike and a second one", [
      prop({ path: "/tours/1/title", value: 42, quote: "second one" }),
      prop({ path: "/tours/2/title", value: "Coffee farm", quote: "not said" }),
    ]);
    expect(reasons(result.rejections)).toEqual([
      ["/tours/1/title", "invalid-value"],
      ["/tours/2/title", "quote-not-found"],
    ]);
    expect(session).toBe(before);
  });

  it("does not add items for a reply that only fills item 0", async () => {
    const { session } = await run(tours, fresh(tours), "Sunrise hike", [
      prop({ path: "/tours/0/title", value: "Sunrise hike", quote: "Sunrise hike" }),
    ]);
    expect(session.arrays).toEqual({});
  });
});

describe("extract: gaps in item indexes", () => {
  it("adds nothing for items 0 and 2 and reports the gap as unknown-path, not as a conflict", async () => {
    const { session, result } = await run(tours, fresh(tours), "Sunrise hike and Night walk", [
      prop({ path: "/tours/0/title", value: "Sunrise hike", quote: "Sunrise hike" }),
      prop({ path: "/tours/2/title", value: "Night walk", quote: "Night walk" }),
    ]);
    expect(session.arrays).toEqual({});
    expect(Object.keys(session.fields).some((p) => p.startsWith("/tours/2/"))).toBe(false);
    expect(Object.keys(session.fields).some((p) => p.startsWith("/tours/1/"))).toBe(false);
    expect(result.accepted.map((a) => [a.proposal.path, a.outcome])).toEqual([["/tours/0/title", "confirmed"]]);
    expect(reasons(result.rejections)).toEqual([["/tours/2/title", "unknown-path"]]);
    expect(result.rejections[0]?.proposal?.path).toBe("/tours/2/title");
  });

  it("adds the run up to the gap and rejects what lies beyond it", async () => {
    const { session, result } = await run(tours, fresh(tours), "A, B and D", [
      prop({ path: "/tours/1/title", value: "B", quote: "B" }),
      prop({ path: "/tours/3/title", value: "D", quote: "D" }),
    ]);
    expect(session.arrays).toEqual({ "/tours": 2 });
    expect(status(session, "/tours/1/title")).toBe("confirmed");
    expect(Object.keys(session.fields).some((p) => p.startsWith("/tours/3/"))).toBe(false);
    expect(reasons(result.rejections)).toEqual([["/tours/3/title", "unknown-path"]]);
  });

  it("never jumps to an index the model wrote far ahead", async () => {
    const before = fresh(tours);
    const { session, result } = await run(tours, before, "Night walk", [
      prop({ path: "/tours/7/title", value: "Night walk", quote: "Night walk" }),
    ]);
    expect(session).toBe(before);
    expect(reasons(result.rejections)).toEqual([["/tours/7/title", "unknown-path"]]);
    expect(result.accepted).toEqual([]);
  });

  it("starts the run at the current item count, not at 1", async () => {
    const two = addItem(fresh(tours), tours, "/tours");
    const { session, result } = await run(tours, two, "A, B, C and E", [
      prop({ path: "/tours/2/title", value: "C", quote: "C" }),
      prop({ path: "/tours/4/title", value: "E", quote: "E" }),
    ]);
    expect(session.arrays).toEqual({ "/tours": 3 });
    expect(reasons(result.rejections)).toEqual([["/tours/4/title", "unknown-path"]]);
  });

  it("does not depend on the order of the proposals", async () => {
    const { session } = await run(tours, fresh(tours), "A B C", [
      prop({ path: "/tours/2/title", value: "C", quote: "C" }),
      prop({ path: "/tours/1/title", value: "B", quote: "B" }),
    ]);
    expect(session.arrays).toEqual({ "/tours": 3 });
    expect(status(session, "/tours/2/title")).toBe("confirmed");
    expect(status(session, "/tours/1/title")).toBe("confirmed");
  });
});

describe("extract: nested arrays", () => {
  it("rejects a harvest line under a plot that does not exist", async () => {
    const before = fresh(farm);
    const { session, result } = await run(farm, before, "en el lote alto cosecha de banano y de cacao", [
      prop({ path: "/plots/1/harvest/0/crop", value: "banano", quote: "banano" }),
      prop({ path: "/plots/1/harvest/1/crop", value: "cacao", quote: "cacao" }),
    ]);
    expect(session).toBe(before);
    expect(reasons(result.rejections)).toEqual([
      ["/plots/1/harvest/0/crop", "unknown-path"],
      ["/plots/1/harvest/1/crop", "unknown-path"],
    ]);
    expect(result.accepted).toEqual([]);
  });

  it("adds a harvest line under a plot that exists", async () => {
    const { session, result } = await run(farm, fresh(farm), "banano y cacao", [
      prop({ path: "/plots/0/harvest/0/crop", value: "banano", quote: "banano" }),
      prop({ path: "/plots/0/harvest/1/crop", value: "cacao", quote: "cacao" }),
    ]);
    expect(session.arrays).toEqual({ "/plots/0/harvest": 2 });
    expect(result.rejections).toEqual([]);
    expect(status(session, "/plots/0/harvest/1/crop")).toBe("confirmed");
  });

  it("adds a plot and its harvest lines named in the same reply, outer array first", async () => {
    const { session, result } = await run(farm, fresh(farm), "lote alto: banano y cacao", [
      // listed inner first on purpose
      prop({ path: "/plots/1/harvest/1/crop", value: "cacao", quote: "cacao" }),
      prop({ path: "/plots/1/harvest/0/crop", value: "banano", quote: "banano" }),
      prop({ path: "/plots/1/name", value: "lote alto", quote: "lote alto" }),
    ]);
    expect(session.arrays).toEqual({ "/plots": 2, "/plots/1/harvest": 2 });
    expect(result.rejections).toEqual([]);
    expect(status(session, "/plots/1/name")).toBe("confirmed");
    expect(status(session, "/plots/1/harvest/0/crop")).toBe("confirmed");
    expect(status(session, "/plots/1/harvest/1/crop")).toBe("confirmed");
  });

  it("does not add a plot because only a harvest line below it was proposed", async () => {
    const { session, result } = await run(farm, fresh(farm), "banano", [
      prop({ path: "/plots/1/harvest/0/crop", value: "banano", quote: "banano" }),
    ]);
    expect(session.arrays).toEqual({});
    expect(Object.keys(session.fields).some((p) => p.startsWith("/plots/1/"))).toBe(false);
    expect(reasons(result.rejections)).toEqual([["/plots/1/harvest/0/crop", "unknown-path"]]);
  });
});

describe("extract: the cap on new items", () => {
  const proposalsFor = (indexes: number[]): { reply: string; proposals: Proposal[] } => ({
    reply: indexes.map((i) => `[${i}]`).join(" "),
    proposals: indexes.map((i) => prop({ path: `/tours/${i}/title`, value: `Tour ${i}`, quote: `[${i}]` })),
  });
  const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

  it("is ten new items per array per turn", () => {
    expect(MAX_NEW_ITEMS_PER_ARRAY).toBe(10);
  });

  it("adds exactly the cap when the reply names that many", async () => {
    const { reply, proposals } = proposalsFor(range(1, MAX_NEW_ITEMS_PER_ARRAY));
    const { session, result } = await run(tours, fresh(tours), reply, proposals);
    expect(session.arrays).toEqual({ "/tours": 1 + MAX_NEW_ITEMS_PER_ARRAY });
    expect(result.rejections).toEqual([]);
  });

  it("ignores the items beyond the cap and reports them as unknown-path", async () => {
    const indexes = range(1, MAX_NEW_ITEMS_PER_ARRAY + 4);
    const { reply, proposals } = proposalsFor(indexes);
    const { session, result } = await run(tours, fresh(tours), reply, proposals);
    expect(session.arrays).toEqual({ "/tours": 1 + MAX_NEW_ITEMS_PER_ARRAY });
    expect(status(session, `/tours/${MAX_NEW_ITEMS_PER_ARRAY}/title`)).toBe("confirmed");
    expect(Object.hasOwn(session.fields, `/tours/${MAX_NEW_ITEMS_PER_ARRAY + 1}/title`)).toBe(false);
    expect(reasons(result.rejections)).toEqual(
      range(MAX_NEW_ITEMS_PER_ARRAY + 1, MAX_NEW_ITEMS_PER_ARRAY + 4).map((i) => [`/tours/${i}/title`, "unknown-path"]),
    );
  });

  it("counts the cap from the items the session already holds", async () => {
    let start = fresh(tours);
    for (let i = 0; i < 3; i++) start = addItem(start, tours, "/tours");
    const { reply, proposals } = proposalsFor(range(4, 4 + MAX_NEW_ITEMS_PER_ARRAY));
    const { session, result } = await run(tours, start, reply, proposals);
    expect(session.arrays).toEqual({ "/tours": 4 + MAX_NEW_ITEMS_PER_ARRAY });
    expect(reasons(result.rejections)).toEqual([[`/tours/${4 + MAX_NEW_ITEMS_PER_ARRAY}/title`, "unknown-path"]]);
  });
});

describe("extract: item indexes (property)", () => {
  it("never holds an item index without every lower index, and adds the contiguous run only", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(fc.integer({ min: 0, max: 30 }), { maxLength: 14 }),
        fc.integer({ min: 0, max: 3 }),
        async (indexes, extra) => {
          let start = fresh(tours);
          for (let i = 0; i < extra; i++) start = addItem(start, tours, "/tours");
          const reply = indexes.map((i) => `[${i}]`).join(" ");
          const proposals = indexes.map((i) =>
            prop({ path: `/tours/${i}/title`, value: `Tour ${i}`, quote: `[${i}]` }),
          );
          const { session, result } = await run(tours, start, reply, proposals);

          const held = [...new Set(Object.keys(session.fields).map((p) => /^\/tours\/(\d+)\//.exec(p)?.[1]))]
            .filter((i): i is string => i !== undefined)
            .map(Number)
            .sort((a, b) => a - b);
          // no index without all lower indexes
          expect(held).toEqual(Array.from({ length: held.length }, (_, i) => i));
          // the bookkeeping count matches what the session holds
          expect(session.arrays["/tours"] ?? 1).toBe(held.length);
          // at most the cap is added in one turn
          expect(held.length).toBeLessThanOrEqual(1 + extra + MAX_NEW_ITEMS_PER_ARRAY);
          expect(held.length).toBeGreaterThanOrEqual(1 + extra);

          // a proposal lands exactly when its item is held; the others are unknown-path rejections
          for (const i of indexes) {
            const path = `/tours/${i}/title`;
            const stored = i < held.length;
            expect(status(session, path) === "confirmed").toBe(stored);
            expect(result.rejections.some((r) => r.path === path && r.reason === "unknown-path")).toBe(!stored);
            expect(result.accepted.some((a) => a.proposal.path === path)).toBe(stored);
          }
          expect(result.rejections.every((r) => r.reason === "unknown-path")).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });
});
