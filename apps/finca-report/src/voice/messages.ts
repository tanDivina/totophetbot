// Plain words shown next to the microphone, per language (R1.5). Written for a tired person after
// a day in the field: short, and always saying that typing works.

import type { Lang } from "../labels.js";
import type { VoiceErrorCode } from "./recognizer.js";

export const VOICE_NOTICES: Record<Lang, Record<VoiceErrorCode, string>> = {
  es: {
    unsupported: "Este navegador no puede escucharte. Escribe tu respuesta en el cuadro de texto.",
    denied: "No tengo permiso para usar el micrófono. Escribe tu respuesta, o permite el micrófono en el navegador.",
    "no-mic": "No encuentro un micrófono. Escribe tu respuesta en el cuadro de texto.",
    network: "Se cortó la conexión y no pude escucharte. Escribe tu respuesta, o intenta de nuevo más tarde.",
    language: "Este navegador no entiende español hablado. Escribe tu respuesta en el cuadro de texto.",
    "no-speech": "No te escuché. Toca el micrófono y habla otra vez, o escribe tu respuesta.",
    failed: "No pude escucharte. Escribe tu respuesta en el cuadro de texto.",
  },
  en: {
    unsupported: "This browser cannot listen to you. Type your answer in the text box.",
    denied: "I do not have permission to use the microphone. Type your answer, or allow the microphone in the browser.",
    "no-mic": "I cannot find a microphone. Type your answer in the text box.",
    network: "The connection dropped and I could not hear you. Type your answer, or try again later.",
    language: "This browser cannot understand spoken English. Type your answer in the text box.",
    "no-speech": "I did not hear you. Tap the microphone and speak again, or type your answer.",
    failed: "I could not hear you. Type your answer in the text box.",
  },
};

/**
 * Shown on the microphone button. It must stay true: the app sends no audio, but the browser
 * converts speech to text with its own service, which the app does not control.
 */
export const VOICE_PRIVACY_NOTE: Record<Lang, string> = {
  es: "El navegador convierte tu voz en texto. La app no guarda ni envía audio. Solo se envía el texto que tú revises y mandes.",
  en: "The browser turns your voice into text. The app does not keep or send audio. Only the text you review and send is sent.",
};

/** Shown above the transcript box while it holds spoken text. */
export const VOICE_REVIEW_HINT: Record<Lang, string> = {
  es: "Revisa lo que dijiste y corrígelo si hace falta. No se envía nada hasta que toques Enviar.",
  en: "Check what you said and fix it if needed. Nothing is sent until you tap Send.",
};

export function voiceNotice(code: VoiceErrorCode, lang: Lang): string {
  return VOICE_NOTICES[lang][code];
}
