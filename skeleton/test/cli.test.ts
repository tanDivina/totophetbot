import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Readable, Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  createLineReader,
  exportBaseName,
  main,
  parseArgs,
  parseFakeScript,
  runInterview,
  UsageError,
  type InterviewIO,
} from "../src/cli/index.js";
import { FakeProvider, type ToolRequest } from "../src/providers/index.js";
import { loadSchema } from "../src/schema/index.js";

// The real tour-onboarding schema, not a test copy. No network, no stdin, no clock.
const schemaFile = fileURLToPath(new URL("../../apps/tour-onboarding/schema.json", import.meta.url));
const schema = loadSchema(JSON.parse(readFileSync(schemaFile, "utf8")) as unknown);

const NOW = "2026-12-01T12:00:00.000Z";

function scripted(replies: string[]) {
  const queue = [...replies];
  const output: string[] = [];
  const saved = new Map<string, string>();
  const io: InterviewIO = {
    async read() {
      return queue.length > 0 ? (queue.shift() as string) : null;
    },
    write(text) {
      output.push(text);
    },
  };
  return {
    io,
    saved,
    text: () => output.join("\n"),
    left: () => queue.length,
    saveFile: async (name: string, content: string) => {
      saved.set(name, content);
      return `out/${name}`;
    },
  };
}

const proposal = (path: string, value: unknown, quote: string, extra: Record<string, unknown> = {}) => ({
  path,
  value,
  quote,
  origin: "reply",
  certainty: "stated",
  ...extra,
});

const extraction = (over: Record<string, unknown> = {}) => ({
  proposals: [],
  skips: [],
  unclear: [],
  confirms: [],
  ...over,
});

const REPLY_ONE =
  "We are Sendero Verde Tours. Book on WhatsApp +593 99 000 0000. We speak Spanish and English. " +
  "Guests can pay cash or bank transfer. The tour is the Sunrise walk to the waterfall, " +
  "a guided walk through cloud forest to a 40 metre waterfall. It takes 3 hours and runs " +
  "Monday, Wednesday and Saturday. It starts early in the morning. A ticket costs 35 US dollars. " +
  "We need at least 4 guests and the biggest group is 2. Included: guide, entrance fee and a snack. " +
  "If it rains hard we move the tour to the next day. You can cancel free up to 24 hours before. " +
  "We meet in front of the church in the main square, two blocks up from the bus station.";

const FIRST_EXTRACTION = extraction({
  proposals: [
    proposal("/operator/businessName", "Sendero Verde Tours", "Sendero Verde Tours"),
    proposal("/operator/contact", "WhatsApp +593 99 000 0000", "WhatsApp +593 99 000 0000"),
    proposal("/operator/languagesSpoken", ["Spanish", "English"], "Spanish and English"),
    proposal("/operator/paymentMethods", ["cash", "bank transfer"], "cash or bank transfer"),
    proposal("/tours/0/name", "Sunrise walk to the waterfall", "Sunrise walk to the waterfall"),
    proposal(
      "/tours/0/description",
      "A guided walk through cloud forest to a 40 metre waterfall.",
      "a guided walk through cloud forest to a 40 metre waterfall",
    ),
    proposal("/tours/0/durationMinutes", 180, "3 hours"),
    proposal("/tours/0/days", ["monday", "wednesday", "saturday"], "Monday, Wednesday and Saturday"),
    proposal("/tours/0/startTimes", ["06:00"], "early in the morning", {
      certainty: "inferred",
      assumption: "early morning read as 06:00",
    }),
    proposal("/tours/0/pricePerPerson", 35, "35 US dollars"),
    proposal("/tours/0/currency", "USD", "US dollars"),
    proposal("/tours/0/minGroup", 4, "at least 4 guests"),
    // Breaks the whole-record rule maxGroup >= minGroup, so the loop must ask again.
    proposal("/tours/0/maxGroup", 2, "the biggest group is 2"),
    proposal("/tours/0/included", ["guide", "entrance fee", "snack"], "guide, entrance fee and a snack"),
    proposal(
      "/tours/0/weatherPolicy",
      "If it rains hard we move the tour to the next day.",
      "If it rains hard we move the tour to the next day",
    ),
    proposal(
      "/tours/0/cancellationPolicy",
      "You can cancel free up to 24 hours before.",
      "cancel free up to 24 hours before",
    ),
    proposal(
      "/tours/0/meetingPoint/place",
      "In front of the church in the main square",
      "in front of the church in the main square",
    ),
    proposal(
      "/tours/0/meetingPoint/directions",
      "Two blocks up from the bus station",
      "two blocks up from the bus station",
    ),
  ],
});

const REPLY_TWO = "Yes, that start time is right. Sorry, the biggest group is 8.";

const SECOND_EXTRACTION = extraction({
  proposals: [proposal("/tours/0/maxGroup", 8, "the biggest group is 8")],
  confirms: ["/tours/0/startTimes"],
});

describe("runInterview against apps/tour-onboarding/schema.json", () => {
  it("runs the whole loop with a fake provider and scripted replies, and exports JSON and Markdown", async () => {
    const provider = new FakeProvider([{ toolInput: FIRST_EXTRACTION }, { toolInput: SECOND_EXTRACTION }]);
    const run = scripted([
      REPLY_ONE, // turn 1: most required fields, one vague start time, one broken group rule
      REPLY_TWO, // turn 2: confirms the start time and fixes maxGroup
      "/done", // optional questions: finish without answering
      "no", // no other tour
      "yes", // approve the summary
    ]);

    const result = await runInterview({
      schema,
      provider,
      language: "en",
      io: run.io,
      baseName: "tour-onboarding",
      saveFile: run.saveFile,
      now: () => NOW,
    });

    expect(result.status).toBe("exported");
    expect(run.left()).toBe(0);

    // Two replies reached the model, nothing else did.
    expect(provider.calls).toHaveLength(2);
    expect(provider.remaining).toBe(0);
    const firstRequest = provider.calls[0]?.request as ToolRequest;
    expect(firstRequest.messages[0]?.content).toContain(REPLY_ONE);

    // The loop asked in the right order and kind.
    const shown = run.text();
    expect(shown).toContain("What is the name of your business, as guests should see it?");
    expect(shown).toContain('I understood "06:00" from "early in the morning"');
    expect(shown).toContain("I assumed: early morning read as 06:00.");
    expect(shown).toContain("That answer does not fit with another answer. Please check it again.");
    expect(shown).toContain("Current answer: 2");
    expect(shown).toContain("The required questions are done. These are optional.");
    expect(shown).toContain('Add another item to "Tours"? (yes/no)');
    expect(shown).toContain("Please check your answers:");

    // Approved, with a hash, and exported to two files named from the approval time.
    expect(result.session.step).toBe("approved");
    const hash = result.session.approval?.hash ?? "";
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect([...run.saved.keys()].sort()).toEqual([
      "tour-onboarding-2026-12-01T12-00-00-000Z.json",
      "tour-onboarding-2026-12-01T12-00-00-000Z.md",
    ]);
    expect(result.status === "exported" && result.files).toEqual([
      "out/tour-onboarding-2026-12-01T12-00-00-000Z.json",
      "out/tour-onboarding-2026-12-01T12-00-00-000Z.md",
    ]);

    const json = JSON.parse(run.saved.get("tour-onboarding-2026-12-01T12-00-00-000Z.json") ?? "null") as {
      operator: Record<string, unknown>;
      tours: Record<string, unknown>[];
    };
    expect(json.operator["businessName"]).toBe("Sendero Verde Tours");
    expect(json.operator["languagesSpoken"]).toEqual(["Spanish", "English"]);
    expect(json.tours).toHaveLength(1);
    const tour = json.tours[0] ?? {};
    expect(tour["startTimes"]).toEqual(["06:00"]);
    expect(tour["minGroup"]).toBe(4);
    expect(tour["maxGroup"]).toBe(8);
    expect(tour["meetingPoint"]).toEqual({
      place: "In front of the church in the main square",
      directions: "Two blocks up from the bus station",
    });
    // Optional fields the person never answered are absent, not invented.
    expect(tour).not.toHaveProperty("pickupOptions");
    expect(tour).not.toHaveProperty("childrenPolicy");

    const markdown = run.saved.get("tour-onboarding-2026-12-01T12-00-00-000Z.md") ?? "";
    expect(markdown).toContain("# Tour listing");
    expect(markdown).toContain("Sendero Verde Tours");
    expect(markdown).toContain(hash);
  });

  it("stops without exporting when the input ends, and never calls the model", async () => {
    const provider = new FakeProvider([]);
    const run = scripted([]);
    const result = await runInterview({
      schema,
      provider,
      language: "en",
      io: run.io,
      saveFile: run.saveFile,
      now: () => NOW,
    });
    expect(result.status).toBe("aborted");
    expect(result.status === "aborted" && result.reason).toBe("input-ended");
    expect(run.saved.size).toBe(0);
    expect(provider.calls).toHaveLength(0);
    expect(run.text()).toContain("Nothing was exported.");
  });

  it("applies /skip itself and does not call the model for it", async () => {
    const provider = new FakeProvider([]);
    const run = scripted(["/skip 1", "/quit"]);
    const result = await runInterview({
      schema,
      provider,
      language: "en",
      io: run.io,
      saveFile: run.saveFile,
      now: () => NOW,
    });
    expect(result.status).toBe("aborted");
    expect(result.status === "aborted" && result.reason).toBe("quit");
    expect(result.session.fields["/operator/businessName"]).toEqual({ status: "skipped" });
    expect(provider.calls).toHaveLength(0);
  });

  it("asks the person which answer is right when two replies disagree, and applies the choice in code", async () => {
    const provider = new FakeProvider([
      {
        toolInput: extraction({
          proposals: [proposal("/operator/businessName", "Sendero Verde Tours", "Sendero Verde Tours")],
        }),
      },
      {
        toolInput: extraction({
          proposals: [proposal("/operator/businessName", "Sendero Verde", "it is called Sendero Verde")],
        }),
      },
    ]);
    const run = scripted([
      "Our business is Sendero Verde Tours",
      "Actually it is called Sendero Verde",
      "2", // the second answer is right
      "/quit",
    ]);
    const result = await runInterview({
      schema,
      provider,
      language: "en",
      io: run.io,
      saveFile: run.saveFile,
      now: () => NOW,
    });
    expect(run.text()).toContain("You gave two different answers for");
    expect(run.text()).toContain("Which one is right? Type 1 or 2.");
    const state = result.session.fields["/operator/businessName"];
    expect(state?.status).toBe("confirmed");
    expect(state?.status === "confirmed" && state.value).toBe("Sendero Verde");
    expect(provider.calls).toHaveLength(2);
  });

  it("speaks Spanish chrome with --lang es and takes the Spanish question hint", async () => {
    const run = scripted([]);
    await runInterview({
      schema,
      provider: new FakeProvider([]),
      language: "es",
      io: run.io,
      saveFile: run.saveFile,
      now: () => NOW,
    });
    expect(run.text()).toContain("¿Cómo se llama su negocio, tal como lo deben ver los huéspedes?");
    expect(run.text()).toContain("La entrevista se detuvo antes de la aprobación.");
  });
});

describe("cli arguments", () => {
  it("parses the schema path and the flags", () => {
    expect(parseArgs(["interview", "s.json"])).toEqual({
      help: false,
      args: { command: "interview", schemaPath: "s.json", language: "en" },
    });
    expect(parseArgs(["interview", "s.json", "--lang", "es", "--fake=script.json", "--out", "dist"])).toEqual({
      help: false,
      args: { command: "interview", schemaPath: "s.json", language: "es", fakePath: "script.json", outDir: "dist" },
    });
  });

  it("ignores a lone -- passed through by the launcher", () => {
    expect(parseArgs(["--", "interview", "s.json"]).help).toBe(false);
  });

  it("rejects bad usage with a UsageError", () => {
    expect(() => parseArgs([])).toThrow(UsageError);
    expect(() => parseArgs(["interview"])).toThrow(UsageError);
    expect(() => parseArgs(["interview", "s.json", "--lang"])).toThrow(UsageError);
    expect(() => parseArgs(["interview", "s.json", "--nope", "x"])).toThrow(UsageError);
    expect(() => parseArgs(["interview", "s.json", "--lang", "not a tag"])).toThrow(UsageError);
  });

  it("reads a fake script and drops anything that is not data", () => {
    const entries = parseFakeScript(
      [{ toolInput: { a: 1 }, match: "ignored" }, { fail: "provider-error" }, { text: "hello" }],
      "script.json",
    );
    expect(entries).toEqual([{ toolInput: { a: 1 } }, { fail: "provider-error" }, { text: "hello" }]);
    expect(() => parseFakeScript({}, "script.json")).toThrow(UsageError);
    expect(() => parseFakeScript([{ fail: "boom" }], "script.json")).toThrow(UsageError);
  });

  it("names exports after the app folder when the file is schema.json", () => {
    expect(exportBaseName(schemaFile)).toBe("tour-onboarding");
    expect(exportBaseName("/x/my-form.json")).toBe("my-form");
  });
});

describe("main when the input ends", () => {
  const FIRST_QUESTION = "What is the name of your business, as guests should see it?";
  const ENDED = "The interview stopped before approval. Nothing was exported.";

  async function runMain(stdin: Readable) {
    const dir = await mkdtemp(join(tmpdir(), "totophetbot-cli-"));
    const script = join(dir, "script.json");
    await writeFile(script, "[]", "utf8");
    let out = "";
    let err = "";
    const stdout = new Writable({
      write(chunk: Buffer, _encoding, done) {
        out += chunk.toString("utf8");
        done();
      },
    });
    const stderr = new Writable({
      write(chunk: Buffer, _encoding, done) {
        err += chunk.toString("utf8");
        done();
      },
    });
    try {
      const code = await main(["interview", schemaFile, "--fake", script, "--out", dir], {
        stdin,
        stdout,
        stderr,
        cwd: dir,
      });
      return { code, out, err };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  it("prints the first questions and exits 1 when stdin ends immediately", async () => {
    const stdin = new Readable({
      read() {
        this.push(null);
      },
    });
    const { code, out, err } = await runMain(stdin);
    expect(out).toContain(FIRST_QUESTION);
    expect(out).toContain(ENDED);
    expect(err).toBe("");
    expect(code).toBe(1);
  });

  it("exits 1 when stdin ends a little later, after the schema has loaded", async () => {
    const stdin = new PassThrough();
    setTimeout(() => stdin.end(), 25);
    const { code, out } = await runMain(stdin);
    expect(out).toContain(FIRST_QUESTION);
    expect(out).toContain(ENDED);
    expect(code).toBe(1);
  });

  it("stops on a piped /quit that arrives before the schema is read", async () => {
    const { code, out } = await runMain(Readable.from(["/quit\n"]));
    expect(out).toContain(FIRST_QUESTION);
    expect(out).toContain(ENDED);
    expect(code).toBe(1);
  });

  it("keeps every piped line and treats the end after them as the end of input", async () => {
    // /skip 1 is applied by code, then /quit stops. The model is never called (the script is empty).
    const { code, out } = await runMain(Readable.from(["/skip 1\n", "/quit\n"]));
    expect(out).toContain(ENDED);
    expect(code).toBe(1);
  });

  it("exits 1 when stdin has already ended before the interview starts", async () => {
    const stdin = Readable.from([]);
    stdin.resume();
    await once(stdin, "end");
    const { code, out } = await runMain(stdin);
    expect(out).toContain(FIRST_QUESTION);
    expect(out).toContain(ENDED);
    expect(code).toBe(1);
  });
});

describe("createLineReader", () => {
  it("returns buffered lines in order, then null once the input has closed", async () => {
    const reader = createLineReader(Readable.from(["one\ntw", "o\nthree\n"]));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(await reader.read()).toBe("one");
    expect(await reader.read()).toBe("two");
    expect(await reader.read()).toBe("three");
    expect(await reader.read()).toBeNull();
    expect(await reader.read()).toBeNull();
    reader.close();
  });

  it("settles a pending read with null when the input ends later", async () => {
    const stdin = new PassThrough();
    const reader = createLineReader(stdin);
    const pending = reader.read();
    stdin.write("hello\n");
    expect(await pending).toBe("hello");
    const last = reader.read();
    stdin.end();
    expect(await last).toBeNull();
    reader.close();
  });

  it("returns the last line when the input ends without a newline", async () => {
    const reader = createLineReader(Readable.from(["no newline"]));
    expect(await reader.read()).toBe("no newline");
    expect(await reader.read()).toBeNull();
    reader.close();
  });

  it("returns null at once for an input that already ended", async () => {
    const stdin = Readable.from([]);
    stdin.resume();
    await once(stdin, "end");
    const reader = createLineReader(stdin);
    expect(await reader.read()).toBeNull();
    reader.close();
  });
});

describe("main", () => {
  const streams = () => {
    let err = "";
    const stderr = new Writable({
      write(chunk: Buffer, _encoding, done) {
        err += chunk.toString("utf8");
        done();
      },
    });
    const stdout = new Writable({
      write(_chunk, _encoding, done) {
        done();
      },
    });
    return { stdin: new PassThrough(), stdout, stderr, cwd: process.cwd(), err: () => err };
  };

  it("exits 2 with the usage line when the arguments are wrong", async () => {
    const s = streams();
    expect(await main(["interview"], s)).toBe(2);
    expect(s.err()).toContain("Usage: totophetbot interview <schema.json>");
  });

  it("exits 2 when the schema file cannot be read, naming the file only", async () => {
    const s = streams();
    expect(await main(["interview", "does-not-exist.json"], s)).toBe(2);
    expect(s.err()).toContain("does-not-exist.json");
  });
});
