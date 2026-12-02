"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createRecognizer,
  typingOnly,
  voiceLanguages,
  type Recognizer,
  type SpeechWindowLike,
  type VoiceErrorCode,
} from "../../src/voice/index.js";

// React glue for the speech wrapper in src/voice. All the logic (language order, error mapping)
// lives there and is tested with a fake speech recognizer. This hook only holds the state the
// microphone button needs. No audio is recorded or kept: the browser's speech API returns text.

export interface VoiceHandlers {
  /** Text heard so far, still changing. */
  onInterim(text: string): void;
  /** The finished transcript of one start. */
  onFinal(text: string): void;
}

export interface VoiceState {
  /** The browser has speech recognition, and nothing has switched it off. False until the page has checked. */
  available: boolean;
  listening: boolean;
  /** Why voice did not work, in the app's own codes. "no-speech" leaves the microphone usable. */
  error: VoiceErrorCode | undefined;
  /** The recognition language tag in use, such as "es-PA". */
  tag: string | undefined;
  start(): void;
  stop(): void;
}

export function useVoice(language: string, handlers: VoiceHandlers): VoiceState {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<VoiceErrorCode | undefined>(undefined);
  const [tag, setTag] = useState<string | undefined>(undefined);
  const recognizer = useRef<Recognizer | undefined>(undefined);

  // The recognizer calls the newest handlers without being rebuilt on every render.
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    const created = createRecognizer(window as unknown as SpeechWindowLike, voiceLanguages(language), {
      onInterim: (text) => latest.current.onInterim(text),
      onFinal: (text) => latest.current.onFinal(text),
      onError: (code) => setError(code),
      onLanguage: (next) => setTag(next),
      onEnd: () => setListening(false),
    });
    recognizer.current = created;
    setSupported(created.supported);
    setError(created.supported ? undefined : "unsupported");
    setListening(false);
    return () => {
      created.stop();
      recognizer.current = undefined;
    };
  }, [language]);

  const start = useCallback(() => {
    setError(undefined);
    setListening(true);
    recognizer.current?.start();
  }, []);

  const stop = useCallback(() => {
    const current = recognizer.current;
    current?.stop();
    if (!current?.listening) setListening(false);
  }, []);

  const available = supported && (error === undefined || !typingOnly(error));
  return { available, listening, error, tag, start, stop };
}
