/**
 * The words the terminal CLI itself prints, in English and Spanish. Question text comes from the
 * schema, not from here. No em dashes in any text.
 */

export interface Messages {
  intro(title: string): string;
  prompt: string;
  examples(list: string[]): string;
  confirmInferred(value: string, quote: string, assumption?: string): string;
  confirmDocument(value: string, document: string, quote: string): string;
  fixValue: string;
  fixRule: string;
  currentValue(value: string): string;
  conflictTitle(label: string): string;
  conflictOption(n: number, value: string, quote: string): string;
  conflictPick: string;
  optionalIntro: string;
  anotherItem(title: string): string;
  summaryTitle: string;
  skippedValue: string;
  approvePrompt: string;
  changePrompt: string;
  couldNotRead: string;
  unknownCommand(command: string): string;
  nothingOptional: string;
  saved(file: string): string;
  ended: string;
  yes: string[];
  no: string[];
}

const en: Messages = {
  intro: (title) =>
    `${title}\nAnswer in your own words. Type /skip to skip a question, /done to finish optional questions, /quit to stop.`,
  prompt: "> ",
  examples: (list) => `For example: ${list.join("; ")}`,
  confirmInferred: (value, quote, assumption) =>
    `I understood "${value}" from "${quote}".${assumption ? ` I assumed: ${assumption}.` : ""} Is that right? Say yes, or give the right answer.`,
  confirmDocument: (value, document, quote) =>
    `I found "${value}" in ${document} ("${quote}"). Is that right? Say yes, or give the right answer.`,
  fixValue: "That answer did not fit what is needed. Please answer again.",
  fixRule: "That answer does not fit with another answer. Please check it again.",
  currentValue: (value) => `Current answer: ${value}`,
  conflictTitle: (label) => `You gave two different answers for "${label}".`,
  conflictOption: (n, value, quote) => `  ${n}) ${value} (you said: "${quote}")`,
  conflictPick: "Which one is right? Type 1 or 2.",
  optionalIntro: "The required questions are done. These are optional.",
  anotherItem: (title) => `Add another item to "${title}"? (yes/no)`,
  summaryTitle: "Please check your answers:",
  skippedValue: "(skipped)",
  approvePrompt: "Is this correct? Type yes to approve, or no to change something.",
  changePrompt: "Type the number of the answer to change, or press Enter to go back.",
  couldNotRead: "I could not read that answer. Please try again.",
  unknownCommand: (command) => `Unknown option: ${command}`,
  nothingOptional: "There is nothing optional to finish right now.",
  saved: (file) => `Saved ${file}`,
  ended: "The interview stopped before approval. Nothing was exported.",
  yes: ["y", "yes", "ok", "okay"],
  no: ["n", "no"],
};

const es: Messages = {
  intro: (title) =>
    `${title}\nResponda con sus propias palabras. Escriba /skip para saltar una pregunta, /done para terminar las preguntas opcionales, /quit para salir.`,
  prompt: "> ",
  examples: (list) => `Por ejemplo: ${list.join("; ")}`,
  confirmInferred: (value, quote, assumption) =>
    `Entendí "${value}" a partir de "${quote}".${assumption ? ` Supuse: ${assumption}.` : ""} ¿Es correcto? Diga sí, o dé la respuesta correcta.`,
  confirmDocument: (value, document, quote) =>
    `Encontré "${value}" en ${document} ("${quote}"). ¿Es correcto? Diga sí, o dé la respuesta correcta.`,
  fixValue: "Esa respuesta no encaja con lo que se necesita. Responda de nuevo, por favor.",
  fixRule: "Esa respuesta no encaja con otra respuesta. Revísela de nuevo, por favor.",
  currentValue: (value) => `Respuesta actual: ${value}`,
  conflictTitle: (label) => `Dio dos respuestas distintas para "${label}".`,
  conflictOption: (n, value, quote) => `  ${n}) ${value} (usted dijo: "${quote}")`,
  conflictPick: "¿Cuál es la correcta? Escriba 1 o 2.",
  optionalIntro: "Las preguntas obligatorias terminaron. Estas son opcionales.",
  anotherItem: (title) => `¿Agregar otro elemento a "${title}"? (sí/no)`,
  summaryTitle: "Revise sus respuestas:",
  skippedValue: "(saltada)",
  approvePrompt: "¿Está correcto? Escriba sí para aprobar, o no para cambiar algo.",
  changePrompt: "Escriba el número de la respuesta que quiere cambiar, o pulse Enter para volver.",
  couldNotRead: "No pude leer esa respuesta. Intente de nuevo, por favor.",
  unknownCommand: (command) => `Opción desconocida: ${command}`,
  nothingOptional: "Ahora no hay nada opcional que terminar.",
  saved: (file) => `Guardado ${file}`,
  ended: "La entrevista se detuvo antes de la aprobación. No se exportó nada.",
  yes: ["s", "si", "sí", "y", "yes", "ok"],
  no: ["n", "no"],
};

/** Messages for a BCP 47 tag. Spanish for any `es` tag, English for everything else. */
export function messagesFor(language: string): Messages {
  return language.toLowerCase().split("-")[0] === "es" ? es : en;
}
