// Speech input wrapper (design section 4). Pure logic: it works with any object shaped like the
// browser speech API, so the language fallback and the error mapping are tested with a fake and
// no browser. There is no React and no DOM type in this file.
//
// The wrapper only turns speech into text and hands the text to the caller. It does not record,
// keep or upload audio, and it never sends anything: the person reads the transcript, corrects it
// and taps Send (see draft.ts). Whatever the browser's own speech service does is outside the app.

import { languageOf } from "../labels.js";

// The parts of the browser API that the wrapper uses. Declared here so the file does not depend on
// the DOM lib. A page passes its window with a cast: `window as unknown as SpeechWindowLike`.
export interface SpeechAlternativeLike {
  readonly transcript: string;
}

export interface SpeechResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: SpeechAlternativeLike | undefined;
}

export interface SpeechResultEventLike {
  readonly results: ArrayLike<SpeechResultLike>;
}

export interface SpeechErrorEventLike {
  readonly error: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechResultEventLike) => void) | null;
  onerror: ((event: SpeechErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

export interface SpeechWindowLike {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
}

/**
 * Why voice did not work, in the app's own words (not the browser's error names).
 * Every code except `no-speech` means the microphone button should stay off and the person types.
 */
export type VoiceErrorCode = "unsupported" | "denied" | "no-mic" | "network" | "language" | "no-speech" | "failed";

export const VOICE_ERROR_CODES: readonly VoiceErrorCode[] = [
  "unsupported",
  "denied",
  "no-mic",
  "network",
  "language",
  "no-speech",
  "failed",
];

/** True when voice cannot be used right now and the typed box is the way to answer. */
export function typingOnly(code: VoiceErrorCode): boolean {
  return code !== "no-speech";
}

/**
 * Map a browser speech error name to a code. `undefined` means "not a failure": the browser
 * reports `aborted` when a recognition is cut short on purpose.
 * `language-not-supported` is handled by the language fallback before it gets here, and reaches
 * this function only when no language is left.
 */
export function mapSpeechError(error: string): VoiceErrorCode | undefined {
  switch (error) {
    case "not-allowed":
    case "service-not-allowed":
      return "denied";
    case "audio-capture":
      return "no-mic";
    case "network":
      return "network";
    case "language-not-supported":
      return "language";
    case "no-speech":
      return "no-speech";
    case "aborted":
      return undefined;
    default:
      return "failed";
  }
}

/**
 * Recognition tags to try, in order. Spanish tries Panama, then Latin American Spanish, then plain
 * Spanish. English uses `en-US`. Anything else counts as Spanish, as `languageOf` does.
 */
export function voiceLanguages(language: string | undefined): readonly string[] {
  return languageOf(language) === "en" ? ["en-US"] : ["es-PA", "es-419", "es"];
}

export interface RecognizerHandlers {
  /** Text heard so far, still changing. Replaces the previous interim text. */
  onInterim(text: string): void;
  /** The finished transcript. Called at most once per start. */
  onFinal(text: string): void;
  onError(code: VoiceErrorCode): void;
  /** The recognition tag now in use, so the screen can show it. */
  onLanguage?(tag: string): void;
  /** Called once after every `start()` when that attempt is over, with or without an error. */
  onEnd?(): void;
}

export interface Recognizer {
  /** The browser has a speech recognition API at all. */
  readonly supported: boolean;
  /** A recognition is running. */
  readonly listening: boolean;
  /** The tag the next or current recognition uses. Undefined when every tag failed. */
  readonly language: string | undefined;
  start(): void;
  stop(): void;
}

interface Run {
  readonly rec: SpeechRecognitionLike;
  /** The latest transcript of this run. */
  text: string;
  /** The latest transcript was already given to `onFinal`. */
  delivered: boolean;
}

/** Join the pieces of one utterance. Browsers often start later pieces with a space. */
function transcriptOf(event: SpeechResultEventLike): { text: string; allFinal: boolean } {
  const pieces: string[] = [];
  let allFinal = true;
  for (let i = 0; i < event.results.length; i += 1) {
    const result = event.results[i];
    const piece = result?.[0]?.transcript.trim() ?? "";
    if (piece === "") continue;
    pieces.push(piece);
    if (!result?.isFinal) allFinal = false;
  }
  return { text: pieces.join(" "), allFinal };
}

/**
 * Wrap the browser speech API.
 *
 * - `langs` is tried in order. When the browser says `language-not-supported` for a tag, the next
 *   tag is tried at once, and the tag that worked is kept for the next `start()`.
 * - Events from a recognition that has already ended or been replaced are ignored.
 * - If the person stops while words are still interim, those words are delivered as the final
 *   transcript, because they are already in the box and the person reviews them anyway.
 */
export function createRecognizer(
  win: SpeechWindowLike,
  langs: readonly string[],
  handlers: RecognizerHandlers,
): Recognizer {
  const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
  let index = 0;
  let active: Run | undefined;

  const detach = (run: Run): void => {
    run.rec.onresult = null;
    run.rec.onerror = null;
    run.rec.onend = null;
    if (active === run) active = undefined;
  };

  const fail = (code: VoiceErrorCode): void => {
    handlers.onError(code);
    handlers.onEnd?.();
  };

  const finish = (run: Run): void => {
    detach(run);
    if (!run.delivered && run.text !== "") handlers.onFinal(run.text);
    handlers.onEnd?.();
  };

  const onResult = (run: Run, event: SpeechResultEventLike): void => {
    const { text, allFinal } = transcriptOf(event);
    if (text === "") return;
    run.text = text;
    run.delivered = allFinal;
    if (allFinal) handlers.onFinal(text);
    else handlers.onInterim(text);
  };

  const onFailure = (run: Run, error: string): void => {
    detach(run);
    if (error === "language-not-supported") {
      index += 1;
      launch();
      return;
    }
    const code = mapSpeechError(error);
    if (code !== undefined) handlers.onError(code);
    handlers.onEnd?.();
  };

  function launch(): void {
    const tag = langs[index];
    if (tag === undefined || Ctor === undefined) {
      fail(Ctor === undefined ? "unsupported" : "language");
      return;
    }
    let rec: SpeechRecognitionLike;
    try {
      rec = new Ctor();
    } catch {
      fail("unsupported");
      return;
    }
    const run: Run = { rec, text: "", delivered: true };
    rec.lang = tag;
    rec.continuous = false;
    rec.interimResults = true;
    rec.onresult = (event) => {
      if (active === run) onResult(run, event);
    };
    rec.onerror = (event) => {
      if (active === run) onFailure(run, event.error);
    };
    rec.onend = () => {
      if (active === run) finish(run);
    };
    active = run;
    handlers.onLanguage?.(tag);
    try {
      rec.start();
    } catch {
      detach(run);
      fail("failed");
    }
  }

  return {
    supported: Ctor !== undefined,
    get listening() {
      return active !== undefined;
    },
    get language() {
      return langs[index];
    },
    start() {
      if (active !== undefined) return;
      launch();
    },
    stop() {
      const run = active;
      if (run === undefined) return;
      try {
        run.rec.stop();
      } catch {
        // The browser had already stopped it. No end event will come, so end it here.
        finish(run);
      }
    },
  };
}
