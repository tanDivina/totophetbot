import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  EMPTY_DRAFT,
  VOICE_ERROR_CODES,
  VOICE_NOTICES,
  VOICE_PRIVACY_NOTE,
  VOICE_REVIEW_HINT,
  canSend,
  createRecognizer,
  draftEdited,
  draftHeard,
  draftSend,
  draftStart,
  draftStopped,
  joinText,
  mapSpeechError,
  typingOnly,
  voiceLanguages,
  voiceNotice,
  type RecognizerHandlers,
  type SpeechRecognitionLike,
  type SpeechResultEventLike,
  type SpeechWindowLike,
  type VoiceErrorCode,
} from "../src/voice/index.js";

// A fake speech recognizer. It records what the wrapper sets and lets a test play browser events.
interface FakeOptions {
  startThrows?: boolean;
  stopThrows?: boolean;
}

function fakeSpeech(options: FakeOptions = {}) {
  class Fake implements SpeechRecognitionLike {
    lang = "";
    continuous = true;
    interimResults = false;
    onresult: ((event: SpeechResultEventLike) => void) | null = null;
    onerror: ((event: { error: string }) => void) | null = null;
    onend: (() => void) | null = null;
    started = 0;
    stopped = 0;
    constructor() {
      instances.push(this);
    }
    start(): void {
      this.started += 1;
      if (options.startThrows) throw new Error("InvalidStateError");
    }
    stop(): void {
      this.stopped += 1;
      if (options.stopThrows) throw new Error("already stopped");
    }
    /** Play a result event. Each part is [text, isFinal]. */
    say(...parts: [string, boolean][]): void {
      const results = parts.map(([transcript, isFinal]) => ({ isFinal, length: 1, 0: { transcript } }));
      this.onresult?.({ results });
    }
    fail(error: string): void {
      this.onerror?.({ error });
    }
    end(): void {
      this.onend?.();
    }
  }
  const instances: Fake[] = [];
  const win: SpeechWindowLike = { SpeechRecognition: Fake };
  return { win, instances };
}

function at<T>(list: readonly T[], i: number): T {
  const item = list[i];
  if (item === undefined) throw new Error(`no item at ${i}`);
  return item;
}

/** Handlers that write every call into one ordered log. */
function recorder() {
  const log: string[] = [];
  const handlers: RecognizerHandlers = {
    onInterim: (text) => log.push(`interim:${text}`),
    onFinal: (text) => log.push(`final:${text}`),
    onError: (code) => log.push(`error:${code}`),
    onLanguage: (tag) => log.push(`lang:${tag}`),
    onEnd: () => log.push("end"),
  };
  return { log, handlers };
}

describe("voiceLanguages (R1.2)", () => {
  it("tries es-PA, then es-419, then es for Spanish", () => {
    expect(voiceLanguages("es")).toEqual(["es-PA", "es-419", "es"]);
    expect(voiceLanguages("es-PA")).toEqual(["es-PA", "es-419", "es"]);
    expect(voiceLanguages(undefined)).toEqual(["es-PA", "es-419", "es"]);
  });

  it("uses en-US for English", () => {
    expect(voiceLanguages("en")).toEqual(["en-US"]);
    expect(voiceLanguages("en-GB")).toEqual(["en-US"]);
  });
});

describe("support", () => {
  it("reports supported when the browser has the API, standard or webkit name", () => {
    const standard = fakeSpeech();
    expect(createRecognizer(standard.win, ["es"], recorder().handlers).supported).toBe(true);

    const prefixed = fakeSpeech();
    const webkitOnly: SpeechWindowLike = { webkitSpeechRecognition: prefixed.win.SpeechRecognition! };
    const { log, handlers } = recorder();
    const rec = createRecognizer(webkitOnly, ["es-PA"], handlers);
    expect(rec.supported).toBe(true);
    rec.start();
    expect(prefixed.instances).toHaveLength(1);
    expect(log).toEqual(["lang:es-PA"]);
  });

  it("prefers the standard name when both exist", () => {
    const standard = fakeSpeech();
    const prefixed = fakeSpeech();
    const win: SpeechWindowLike = {
      SpeechRecognition: standard.win.SpeechRecognition!,
      webkitSpeechRecognition: prefixed.win.SpeechRecognition!,
    };
    createRecognizer(win, ["es"], recorder().handlers).start();
    expect(standard.instances).toHaveLength(1);
    expect(prefixed.instances).toHaveLength(0);
  });

  it("missing: reports unsupported on start and creates nothing", () => {
    const { log, handlers } = recorder();
    const rec = createRecognizer({}, voiceLanguages("es"), handlers);
    expect(rec.supported).toBe(false);
    rec.start();
    expect(log).toEqual(["error:unsupported", "end"]);
    expect(rec.listening).toBe(false);
  });

  it("missing: a constructor that throws counts as unsupported", () => {
    class Broken {
      constructor() {
        throw new Error("no recognizer here");
      }
    }
    const { log, handlers } = recorder();
    const rec = createRecognizer({ SpeechRecognition: Broken as unknown as new () => SpeechRecognitionLike }, ["es"], handlers);
    rec.start();
    expect(log).toEqual(["error:unsupported", "end"]);
  });
});

describe("starting", () => {
  it("starts es-PA first with interim results and one utterance", () => {
    const { win, instances } = fakeSpeech();
    const { log, handlers } = recorder();
    const rec = createRecognizer(win, voiceLanguages("es"), handlers);
    expect(rec.language).toBe("es-PA");
    rec.start();
    const first = at(instances, 0);
    expect(first.lang).toBe("es-PA");
    expect(first.interimResults).toBe(true);
    expect(first.continuous).toBe(false);
    expect(first.started).toBe(1);
    expect(rec.listening).toBe(true);
    expect(log).toEqual(["lang:es-PA"]);
  });

  it("ignores a second start while listening", () => {
    const { win, instances } = fakeSpeech();
    const rec = createRecognizer(win, ["es-PA"], recorder().handlers);
    rec.start();
    rec.start();
    expect(instances).toHaveLength(1);
  });

  it("failing: a start that throws reports failed and is not listening", () => {
    const { win } = fakeSpeech({ startThrows: true });
    const { log, handlers } = recorder();
    const rec = createRecognizer(win, ["es-PA"], handlers);
    rec.start();
    expect(log).toEqual(["lang:es-PA", "error:failed", "end"]);
    expect(rec.listening).toBe(false);
  });
});

describe("language fallback (R1.2)", () => {
  it("moves from es-PA to es-419 to es when the browser says language-not-supported", () => {
    const { win, instances } = fakeSpeech();
    const { log, handlers } = recorder();
    const rec = createRecognizer(win, voiceLanguages("es"), handlers);
    rec.start();
    at(instances, 0).fail("language-not-supported");
    expect(at(instances, 1).lang).toBe("es-419");
    expect(at(instances, 1).started).toBe(1);
    expect(rec.language).toBe("es-419");
    at(instances, 1).fail("language-not-supported");
    expect(at(instances, 2).lang).toBe("es");
    expect(log).toEqual(["lang:es-PA", "lang:es-419", "lang:es"]);
    expect(rec.listening).toBe(true);
  });

  it("falls back to typing when no language is left, and stays that way", () => {
    const { win, instances } = fakeSpeech();
    const { log, handlers } = recorder();
    const rec = createRecognizer(win, voiceLanguages("es"), handlers);
    rec.start();
    at(instances, 0).fail("language-not-supported");
    at(instances, 1).fail("language-not-supported");
    at(instances, 2).fail("language-not-supported");
    expect(log.slice(3)).toEqual(["error:language", "end"]);
    expect(rec.listening).toBe(false);
    expect(rec.language).toBeUndefined();
    expect(typingOnly("language")).toBe(true);

    rec.start();
    expect(instances).toHaveLength(3);
    expect(log.slice(5)).toEqual(["error:language", "end"]);
  });

  it("remembers the tag that worked for the next start", () => {
    const { win, instances } = fakeSpeech();
    const rec = createRecognizer(win, voiceLanguages("es"), recorder().handlers);
    rec.start();
    at(instances, 0).fail("language-not-supported");
    at(instances, 1).say(["hola", true]);
    at(instances, 1).end();
    rec.start();
    expect(at(instances, 2).lang).toBe("es-419");
  });

  it("ignores late events from the recognition it replaced", () => {
    const { win, instances } = fakeSpeech();
    const { log, handlers } = recorder();
    const rec = createRecognizer(win, voiceLanguages("es"), handlers);
    rec.start();
    const old = at(instances, 0);
    old.fail("language-not-supported");
    const before = [...log];
    old.say(["ruido", true]);
    old.fail("network");
    old.end();
    expect(log).toEqual(before);
    expect(rec.listening).toBe(true);
  });

  it("English has one tag, so a language error goes straight to typing", () => {
    const { win, instances } = fakeSpeech();
    const { log, handlers } = recorder();
    createRecognizer(win, voiceLanguages("en"), handlers).start();
    at(instances, 0).fail("language-not-supported");
    expect(at(instances, 0).lang).toBe("en-US");
    expect(log).toEqual(["lang:en-US", "error:language", "end"]);
  });
});

describe("transcripts (R1.3, R1.4)", () => {
  it("passes interim text live, then the final transcript once, then ends", () => {
    const { win, instances } = fakeSpeech();
    const { log, handlers } = recorder();
    const rec = createRecognizer(win, ["es-PA"], handlers);
    rec.start();
    const run = at(instances, 0);
    run.say(["cosechamos", false]);
    run.say(["cosechamos cuarenta kilos", false]);
    run.say(["cosechamos cuarenta kilos", true]);
    run.end();
    expect(log).toEqual([
      "lang:es-PA",
      "interim:cosechamos",
      "interim:cosechamos cuarenta kilos",
      "final:cosechamos cuarenta kilos",
      "end",
    ]);
    expect(rec.listening).toBe(false);
  });

  it("joins the pieces of one utterance with single spaces", () => {
    const { win, instances } = fakeSpeech();
    const { log, handlers } = recorder();
    createRecognizer(win, ["es-PA"], handlers).start();
    at(instances, 0).say([" cuarenta kilos", true], [" de cacao", false]);
    expect(log.at(-1)).toBe("interim:cuarenta kilos de cacao");
  });

  it("ignores blank transcripts", () => {
    const { win, instances } = fakeSpeech();
    const { log, handlers } = recorder();
    createRecognizer(win, ["es-PA"], handlers).start();
    at(instances, 0).say(["   ", true]);
    at(instances, 0).end();
    expect(log).toEqual(["lang:es-PA", "end"]);
  });

  it("stop asks the browser to stop, and words still interim become the final transcript once", () => {
    const { win, instances } = fakeSpeech();
    const { log, handlers } = recorder();
    const rec = createRecognizer(win, ["es-PA"], handlers);
    rec.start();
    at(instances, 0).say(["unos sacos", false]);
    rec.stop();
    expect(at(instances, 0).stopped).toBe(1);
    at(instances, 0).end();
    expect(log).toEqual(["lang:es-PA", "interim:unos sacos", "final:unos sacos", "end"]);
  });

  it("does not repeat a final transcript that was already delivered", () => {
    const { win, instances } = fakeSpeech();
    const { log, handlers } = recorder();
    const rec = createRecognizer(win, ["es-PA"], handlers);
    rec.start();
    at(instances, 0).say(["lote alto", true]);
    rec.stop();
    at(instances, 0).end();
    expect(log.filter((entry) => entry.startsWith("final:"))).toEqual(["final:lote alto"]);
  });

  it("stop with nothing running does nothing", () => {
    const { win } = fakeSpeech();
    const { log, handlers } = recorder();
    createRecognizer(win, ["es-PA"], handlers).stop();
    expect(log).toEqual([]);
  });

  it("ends the attempt itself when the browser refuses to stop", () => {
    const { win, instances } = fakeSpeech({ stopThrows: true });
    const { log, handlers } = recorder();
    const rec = createRecognizer(win, ["es-PA"], handlers);
    rec.start();
    at(instances, 0).say(["mucha lluvia", false]);
    rec.stop();
    expect(log).toEqual(["lang:es-PA", "interim:mucha lluvia", "final:mucha lluvia", "end"]);
    expect(rec.listening).toBe(false);
  });
});

describe("errors fall back to typing (R1.5)", () => {
  const cases: [string, VoiceErrorCode][] = [
    ["not-allowed", "denied"],
    ["service-not-allowed", "denied"],
    ["audio-capture", "no-mic"],
    ["network", "network"],
    ["no-speech", "no-speech"],
    ["bad-grammar", "failed"],
    ["a-new-browser-error", "failed"],
  ];

  it.each(cases)("maps %s to %s, ends once, and ignores late events", (browserError, code) => {
    const { win, instances } = fakeSpeech();
    const { log, handlers } = recorder();
    const rec = createRecognizer(win, ["es-PA"], handlers);
    rec.start();
    at(instances, 0).fail(browserError);
    expect(mapSpeechError(browserError)).toBe(code);
    expect(log).toEqual(["lang:es-PA", `error:${code}`, "end"]);
    expect(rec.listening).toBe(false);
    expect(typingOnly(code)).toBe(code !== "no-speech");

    at(instances, 0).say(["tarde", true]);
    at(instances, 0).end();
    expect(log).toHaveLength(3);
  });

  it("aborted is not an error", () => {
    const { win, instances } = fakeSpeech();
    const { log, handlers } = recorder();
    createRecognizer(win, ["es-PA"], handlers).start();
    at(instances, 0).fail("aborted");
    expect(log).toEqual(["lang:es-PA", "end"]);
    expect(mapSpeechError("aborted")).toBeUndefined();
  });

  it("an error does not turn interim words into a final transcript", () => {
    const { win, instances } = fakeSpeech();
    const { log, handlers } = recorder();
    createRecognizer(win, ["es-PA"], handlers).start();
    at(instances, 0).say(["poda en el lote", false]);
    at(instances, 0).fail("network");
    expect(log.some((entry) => entry.startsWith("final:"))).toBe(false);
  });

  it("can start again after a no-speech timeout", () => {
    const { win, instances } = fakeSpeech();
    const rec = createRecognizer(win, ["es-PA"], recorder().handlers);
    rec.start();
    at(instances, 0).fail("no-speech");
    rec.start();
    expect(instances).toHaveLength(2);
    expect(rec.listening).toBe(true);
  });
});

describe("transcript box (R1.4, R1.5)", () => {
  it("fills live from speech and keeps the text for review", () => {
    let draft = draftStart(EMPTY_DRAFT);
    draft = draftHeard(draft, "cosechamos");
    expect(draft.text).toBe("cosechamos");
    draft = draftHeard(draft, "cosechamos cuarenta kilos");
    expect(draft.text).toBe("cosechamos cuarenta kilos");
    draft = draftStopped(draft);
    expect(draft.text).toBe("cosechamos cuarenta kilos");
    expect(draft.dictating).toBe(false);
  });

  it("adds speech after text that was typed first, without doubling it", () => {
    let draft = draftEdited(EMPTY_DRAFT, "Lote del rio.");
    draft = draftStart(draft);
    draft = draftHeard(draft, "podamos");
    draft = draftHeard(draft, "podamos y deshierbamos");
    expect(draft.text).toBe("Lote del rio. podamos y deshierbamos");
  });

  it("lets the person correct the transcript, and a correction is never overwritten", () => {
    let draft = draftStart(EMPTY_DRAFT);
    draft = draftHeard(draft, "monilia en el lote alto");
    draft = draftEdited(draft, "monilia en el lote bajo");
    draft = draftHeard(draft, "monilia en el lote alto y dos");
    expect(draft.text).toBe("monilia en el lote bajo");
  });

  it("sends only on request, trimmed, and empties the box", () => {
    let draft = draftStart(EMPTY_DRAFT);
    draft = draftHeard(draft, "  cuarenta kilos  ");
    draft = draftStopped(draft);
    expect(draft.text).toBe("cuarenta kilos");
    const sent = draftSend(draft);
    expect(sent?.text).toBe("cuarenta kilos");
    expect(sent?.next).toEqual(EMPTY_DRAFT);
  });

  it("does not send a blank box", () => {
    expect(canSend(EMPTY_DRAFT)).toBe(false);
    expect(draftSend(EMPTY_DRAFT)).toBeUndefined();
    expect(canSend(draftEdited(EMPTY_DRAFT, "   "))).toBe(false);
    expect(draftSend(draftEdited(EMPTY_DRAFT, "   "))).toBeUndefined();
    expect(canSend(draftEdited(EMPTY_DRAFT, "si"))).toBe(true);
  });

  it("ignores speech when dictation was not started", () => {
    expect(draftHeard(EMPTY_DRAFT, "hola")).toBe(EMPTY_DRAFT);
  });

  it("typing works with no voice at all", () => {
    const { log, handlers } = recorder();
    const rec = createRecognizer({}, ["es-PA"], handlers);
    rec.start();
    expect(log).toEqual(["error:unsupported", "end"]);
    const draft = draftEdited(EMPTY_DRAFT, "ayer fue lluvia fuerte");
    expect(draftSend(draft)?.text).toBe("ayer fue lluvia fuerte");
  });

  it("joinText puts one space between the parts", () => {
    expect(joinText("", "hola")).toBe("hola");
    expect(joinText("hola ", "  mundo ")).toBe("hola mundo");
    expect(joinText("hola", "   ")).toBe("hola");
  });
});

describe("plain-language notices (R1.5)", () => {
  it("has a Spanish and an English notice for every code, and each says to type", () => {
    for (const code of VOICE_ERROR_CODES) {
      const es = voiceNotice(code, "es");
      const en = voiceNotice(code, "en");
      expect(es.length).toBeGreaterThan(10);
      expect(en.length).toBeGreaterThan(10);
      expect(es).not.toBe(en);
      expect(es).toMatch(/escrib/i);
      expect(en).toMatch(/type/i);
    }
    expect(Object.keys(VOICE_NOTICES.es).sort()).toEqual([...VOICE_ERROR_CODES].sort());
    expect(Object.keys(VOICE_NOTICES.en).sort()).toEqual([...VOICE_ERROR_CODES].sort());
  });

  it("says the app sends no audio, only reviewed text, and that the browser does the listening", () => {
    expect(VOICE_PRIVACY_NOTE.es).toMatch(/navegador/i);
    expect(VOICE_PRIVACY_NOTE.es).toMatch(/no guarda ni envía audio/i);
    expect(VOICE_PRIVACY_NOTE.es).toMatch(/solo se envía el texto/i);
    expect(VOICE_PRIVACY_NOTE.en).toMatch(/browser/i);
    expect(VOICE_PRIVACY_NOTE.en).toMatch(/does not keep or send audio/i);
    expect(VOICE_PRIVACY_NOTE.en).toMatch(/only the text/i);
    expect(VOICE_REVIEW_HINT.es).toMatch(/no se envía nada/i);
    expect(VOICE_REVIEW_HINT.en).toMatch(/nothing is sent/i);
  });
});

describe("voice source rules", () => {
  const dir = new URL("../src/voice/", import.meta.url);
  const files = readdirSync(dir).filter((name) => name.endsWith(".ts"));
  const sources = files.map((name) => ({ name, text: readFileSync(new URL(name, dir), "utf8") }));
  // Spelled in pieces so this test file itself stays free of the words it checks for.
  const emDash = String.fromCharCode(0x2014);
  const bannedWord = ["cere", "monial"].join("");

  it("finds the voice files", () => {
    expect(files).toEqual(expect.arrayContaining(["draft.ts", "index.ts", "messages.ts", "recognizer.ts"]));
  });

  it("never records, stores or sends audio, and never logs (R1.3)", () => {
    const forbidden = /MediaRecorder|getUserMedia|AudioContext|\bBlob\b|\bfetch\b|XMLHttpRequest|WebSocket|sendBeacon|FormData|localStorage|console\./;
    for (const { name, text } of sources) {
      expect(text, name).not.toMatch(forbidden);
    }
  });

  it("uses no deep skeleton imports", () => {
    for (const { name, text } of sources) {
      expect(text, name).not.toMatch(/skeleton\/(src|dist)/);
    }
  });

  it("has no em dashes, emoji, or the banned cacao word", () => {
    for (const { name, text } of sources) {
      expect(text.includes(emDash), name).toBe(false);
      expect(text, name).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(text.toLowerCase().includes(bannedWord), name).toBe(false);
    }
  });
});
