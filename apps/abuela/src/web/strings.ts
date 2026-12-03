import type { Lang } from "../labels.js";

// Fixed words of the web skin, one table per language. The interview questions come from the
// schema hints, the prompts and the question framing, and the recipe card comes from the export
// templates, not from here. Both tables must have the same keys, which the type and
// test/web-strings.test.ts check.

export interface Strings {
  appName: string;
  loading: string;
  startOver: string;
  startOverConfirm: string;
  startOverCancel: string;
  language: string;
  privacyNote: string;

  // Language pick
  pickTitle: string;
  pickIntro: string;
  pickEnglish: string;
  pickSpanish: string;

  // Interview
  progress: (done: number, total: number) => string;
  questionsHeading: string;
  replyLabel: string;
  replyHint: string;
  send: string;
  sending: string;
  skip: string;
  skipped: string;
  confirmYes: string;
  confirmOrType: string;
  conflictEarlier: string;
  conflictLater: string;
  optionalIntro: string;
  nothingToAdd: string;
  anotherTitle: string;
  anotherYes: string;
  anotherNo: string;
  answersSoFar: (count: number) => string;
  change: string;
  changeFor: (label: string) => string;
  couldNotRead: string;
  nothingFound: string;

  // Amount card: the person's own words next to the proposed amount and unit
  amountHeading: (n: number, name?: string) => string;
  amountYourWords: string;
  amountProposed: string;
  amountAssumed: (text: string) => string;
  amountAsk: string;

  // Errors, by the code the server route returns
  errorProviderNotConfigured: string;
  errorBadRequest: string;
  errorSession: string;
  errorModel: string;
  errorRateLimited: string;
  errorTooManyTurns: string;
  errorNetwork: string;
  errorTryAgain: string;
  errorStorage: string;

  // Review
  reviewTitle: string;
  reviewIntro: string;
  dishHeading: string;
  moreHeading: string;
  ingredientHeading: (n: number, name?: string) => string;
  approve: string;
  approvedTitle: string;
  approvedIntro: string;
  approvedChangeNote: string;

  // Export
  exportTitle: string;
  exportCardTitle: string;
  exportCardNote: string;
  exportJsonTitle: string;
  exportJsonNote: string;
  copy: string;
  copied: string;
  copyFailed: string;
  download: string;
  preview: string;
}

const en: Strings = {
  appName: "Family recipe",
  loading: "Loading",
  startOver: "Start over",
  startOverConfirm: "Yes, erase this interview",
  startOverCancel: "Keep it",
  language: "Language",
  privacyNote: "Your answers stay in this browser. The server reads each reply once and keeps nothing.",

  pickTitle: "Tell us your family recipe",
  pickIntro:
    "A short interview. We ask, you answer in your own words, and we write it down as a recipe card for the family.",
  pickEnglish: "English",
  pickSpanish: "Español",

  progress: (done, total) => `${done} of ${total} required answers`,
  questionsHeading: "Next questions",
  replyLabel: "Your reply",
  replyHint: "Answer in English or Spanish. You can answer several questions in one message.",
  send: "Send",
  sending: "Reading",
  skip: "Skip",
  skipped: "Skipped",
  confirmYes: "Yes, that is right",
  confirmOrType: "If it is not right, type the correct answer below.",
  conflictEarlier: "Earlier you said",
  conflictLater: "Just now you said",
  optionalIntro: "The required answers are done. These details are optional, and they make the card richer.",
  nothingToAdd: "Nothing to add",
  anotherTitle: "Is there another ingredient to add?",
  anotherYes: "Add another ingredient",
  anotherNo: "No, that is all",
  answersSoFar: (count) => `Your answers so far (${count})`,
  change: "Change",
  changeFor: (label) => `Change ${label}`,
  couldNotRead: "I could not read that reply. Please try again, in other words if you can.",
  nothingFound: "I did not find an answer to these questions in your reply.",

  amountHeading: (n, name) => (name ? `Ingredient ${n}: ${name}` : `Ingredient ${n}`),
  amountYourWords: "Your words",
  amountProposed: "I read that as",
  amountAssumed: (text) => `I assumed: ${text}`,
  amountAsk: "Is that right? If not, type the amount you mean below.",

  errorProviderNotConfigured:
    "The model provider is not configured, so the interview cannot continue. Your answers are safe. Please tell the person who runs this app.",
  errorBadRequest: "That reply could not be sent. Please check it and try again.",
  errorSession: "This saved interview does not fit the current version. Start over to continue.",
  errorModel: "The AI model did not answer. Please try again in a moment.",
  errorRateLimited: "That is a lot of messages in a short time. Please wait a moment and try again.",
  errorTooManyTurns:
    "This interview has reached the length we allow in one session. Please review and export what you have, or start a new one.",
  errorNetwork: "No connection to the server. Check your internet and try again.",
  errorTryAgain: "Something went wrong. Please try again.",
  errorStorage:
    "This browser cannot save your answers, so they will be lost if you close or reload the page. Keep this page open. You can still export your recipe.",

  reviewTitle: "Check your recipe",
  reviewIntro: "Read every answer. Nothing is exported until you approve.",
  dishHeading: "The dish",
  moreHeading: "Steps and story",
  ingredientHeading: (n, name) => (name ? `Ingredient ${n}: ${name}` : `Ingredient ${n}`),
  approve: "Approve my recipe",
  approvedTitle: "Approved",
  approvedIntro: "Your recipe card is ready. Copy it or download it below.",
  approvedChangeNote: "If you change an answer, you will approve again before exporting.",

  exportTitle: "Export",
  exportCardTitle: "Recipe card",
  exportCardNote: "Markdown text. Paste it into a document, or print it.",
  exportJsonTitle: "Data (JSON)",
  exportJsonNote: "Every approved answer, for an archive or another tool.",
  copy: "Copy",
  copied: "Copied",
  copyFailed: "Copy did not work. Select the text and copy it by hand.",
  download: "Download",
  preview: "Show text",
};

const es: Strings = {
  appName: "Receta de familia",
  loading: "Cargando",
  startOver: "Empezar de nuevo",
  startOverConfirm: "Sí, borrar esta entrevista",
  startOverCancel: "Conservarla",
  language: "Idioma",
  privacyNote: "Sus respuestas se quedan en este navegador. El servidor lee cada respuesta una vez y no guarda nada.",

  pickTitle: "Cuéntenos su receta de familia",
  pickIntro:
    "Una entrevista corta. Le preguntamos, usted responde con sus propias palabras y lo escribimos como una tarjeta de receta para la familia.",
  pickEnglish: "English",
  pickSpanish: "Español",

  progress: (done, total) => `${done} de ${total} respuestas necesarias`,
  questionsHeading: "Siguientes preguntas",
  replyLabel: "Su respuesta",
  replyHint: "Responda en español o en inglés. Puede responder varias preguntas en un solo mensaje.",
  send: "Enviar",
  sending: "Leyendo",
  skip: "Omitir",
  skipped: "Omitido",
  confirmYes: "Sí, es correcto",
  confirmOrType: "Si no es correcto, escriba abajo la respuesta correcta.",
  conflictEarlier: "Antes dijo",
  conflictLater: "Ahora dijo",
  optionalIntro: "Ya tenemos lo necesario. Estos datos son opcionales y hacen la tarjeta más rica.",
  nothingToAdd: "No tengo nada más",
  anotherTitle: "¿Hay otro ingrediente para agregar?",
  anotherYes: "Agregar otro ingrediente",
  anotherNo: "No, eso es todo",
  answersSoFar: (count) => `Sus respuestas hasta ahora (${count})`,
  change: "Cambiar",
  changeFor: (label) => `Cambiar ${label}`,
  couldNotRead: "No pude leer esa respuesta. Inténtelo de nuevo, con otras palabras si puede.",
  nothingFound: "No encontré una respuesta a estas preguntas en su mensaje.",

  amountHeading: (n, name) => (name ? `Ingrediente ${n}: ${name}` : `Ingrediente ${n}`),
  amountYourWords: "Sus palabras",
  amountProposed: "Lo entendí como",
  amountAssumed: (text) => `Mi suposición: ${text}`,
  amountAsk: "¿Es correcto? Si no, escriba abajo la cantidad que quiere decir.",

  errorProviderNotConfigured:
    "El proveedor del modelo no está configurado, así que la entrevista no puede continuar. Sus respuestas están a salvo. Avise a quien administra esta aplicación.",
  errorBadRequest: "No se pudo enviar esa respuesta. Revísela e inténtelo de nuevo.",
  errorSession: "Esta entrevista guardada no corresponde a la versión actual. Empiece de nuevo para continuar.",
  errorModel: "El modelo de IA no respondió. Inténtelo de nuevo en un momento.",
  errorRateLimited: "Son muchos mensajes en poco tiempo. Espere un momento e inténtelo de nuevo.",
  errorTooManyTurns:
    "Esta entrevista llegó al largo que permitimos en una sesión. Revise y exporte lo que tiene, o empiece una nueva.",
  errorNetwork: "No hay conexión con el servidor. Revise su internet e inténtelo de nuevo.",
  errorTryAgain: "Algo salió mal. Inténtelo de nuevo.",
  errorStorage:
    "Este navegador no puede guardar sus respuestas, así que se perderán si cierra o recarga la página. Mantenga esta página abierta. Todavía puede exportar su receta.",

  reviewTitle: "Revise su receta",
  reviewIntro: "Lea cada respuesta. No se exporta nada hasta que usted apruebe.",
  dishHeading: "El plato",
  moreHeading: "Pasos e historia",
  ingredientHeading: (n, name) => (name ? `Ingrediente ${n}: ${name}` : `Ingrediente ${n}`),
  approve: "Aprobar mi receta",
  approvedTitle: "Aprobada",
  approvedIntro: "Su tarjeta de receta está lista. Cópiela o descárguela abajo.",
  approvedChangeNote: "Si cambia una respuesta, tendrá que aprobar de nuevo antes de exportar.",

  exportTitle: "Exportar",
  exportCardTitle: "Tarjeta de receta",
  exportCardNote: "Texto en Markdown. Péguelo en un documento, o imprímalo.",
  exportJsonTitle: "Datos (JSON)",
  exportJsonNote: "Todas las respuestas aprobadas, para un archivo u otra herramienta.",
  copy: "Copiar",
  copied: "Copiado",
  copyFailed: "No se pudo copiar. Seleccione el texto y cópielo a mano.",
  download: "Descargar",
  preview: "Ver texto",
};

export const STRINGS: Record<Lang, Strings> = { en, es };
