import type { Lang } from "../labels.js";

// Fixed words of the web skin, one table per language. The interview questions and the listing
// come from the schema hints, the prompts and the export templates, not from here.
// Both tables must have the same keys, which the type and test/web-strings.test.ts check.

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

  // Errors, by the code the server route returns
  errorMissingCredentials: string;
  errorBadRequest: string;
  errorSession: string;
  errorModel: string;
  errorNetwork: string;
  errorTryAgain: string;

  // Review
  reviewTitle: string;
  reviewIntro: string;
  operatorHeading: string;
  tourHeading: (n: number, name?: string) => string;
  approve: string;
  approvedTitle: string;
  approvedIntro: string;
  approvedChangeNote: string;

  // Export
  exportTitle: string;
  exportJsonTitle: string;
  exportJsonNote: string;
  exportMarkdownTitle: string;
  exportMarkdownNote: string;
  exportWhatsAppTitle: string;
  exportWhatsAppNote: string;
  exportJsonLdTitle: string;
  exportJsonLdNote: string;
  exportBlocked: string;
  copy: string;
  copied: string;
  copyFailed: string;
  download: string;
  preview: string;
}

const en: Strings = {
  appName: "Tour listing",
  loading: "Loading",
  startOver: "Start over",
  startOverConfirm: "Yes, erase this interview",
  startOverCancel: "Keep it",
  language: "Language",
  privacyNote: "Your answers stay in this browser. The server reads each reply once and keeps nothing.",

  pickTitle: "Tell us about your tours",
  pickIntro:
    "A short interview. We ask, you answer in your own words, and we turn it into a listing guests can book from.",
  pickEnglish: "English",
  pickSpanish: "Español",

  progress: (done, total) => `${done} of ${total} required answers`,
  questionsHeading: "Next questions",
  replyLabel: "Your reply",
  replyHint: "Answer in English or Spanish. You can answer several questions in one message.",
  send: "Send",
  sending: "Reading your reply",
  skip: "Skip",
  skipped: "Skipped",
  confirmYes: "Yes, that is right",
  confirmOrType: "If it is not right, type the correct answer below.",
  conflictEarlier: "Earlier you said",
  conflictLater: "Just now you said",
  optionalIntro: "The required answers are done. These optional details help guests decide.",
  nothingToAdd: "Nothing to add",
  anotherTitle: "Do you have another tour to add?",
  anotherYes: "Add another tour",
  anotherNo: "No, that is all",
  answersSoFar: (count) => `Your answers so far (${count})`,
  change: "Change",
  changeFor: (label) => `Change ${label}`,
  couldNotRead: "I could not read that reply. Please try again, in other words if you can.",
  nothingFound: "I did not find an answer to these questions in your reply.",

  errorMissingCredentials:
    "The server is not set up to reach the AI model yet (AWS credentials are missing). Your answers are safe. Please tell the person who runs this app.",
  errorBadRequest: "That reply could not be sent. Please check it and try again.",
  errorSession: "This saved interview does not fit the current version. Start over to continue.",
  errorModel: "The AI model did not answer. Please try again in a moment.",
  errorNetwork: "No connection to the server. Check your internet and try again.",
  errorTryAgain: "Something went wrong. Please try again.",

  reviewTitle: "Review your listing",
  reviewIntro: "Check every answer. Nothing is exported until you approve.",
  operatorHeading: "Your business",
  tourHeading: (n, name) => (name ? `Tour ${n}: ${name}` : `Tour ${n}`),
  approve: "Approve my listing",
  approvedTitle: "Approved",
  approvedIntro: "Your listing is ready. Copy or download it below.",
  approvedChangeNote: "If you change an answer, you will approve again before exporting.",

  exportTitle: "Export",
  exportJsonTitle: "Data (JSON)",
  exportJsonNote: "Every approved answer, for a developer or another tool.",
  exportMarkdownTitle: "Listing (Markdown)",
  exportMarkdownNote: "One listing per tour, for a website or a booking site.",
  exportWhatsAppTitle: "WhatsApp text",
  exportWhatsAppNote: "Plain text. Paste it into a chat.",
  exportJsonLdTitle: "Search data (JSON-LD)",
  exportJsonLdNote: "schema.org TouristTrip, for search engines. Paste it into your website.",
  exportBlocked: "The listing changed after approval. Approve it again to export.",
  copy: "Copy",
  copied: "Copied",
  copyFailed: "Copy did not work. Select the text and copy it by hand.",
  download: "Download",
  preview: "Show text",
};

const es: Strings = {
  appName: "Ficha de tour",
  loading: "Cargando",
  startOver: "Empezar de nuevo",
  startOverConfirm: "Sí, borrar esta entrevista",
  startOverCancel: "Conservarla",
  language: "Idioma",
  privacyNote: "Sus respuestas se quedan en este navegador. El servidor lee cada respuesta una vez y no guarda nada.",

  pickTitle: "Cuéntenos de sus tours",
  pickIntro:
    "Una entrevista corta. Le preguntamos, usted responde con sus palabras y lo convertimos en una ficha para que los huéspedes reserven.",
  pickEnglish: "English",
  pickSpanish: "Español",

  progress: (done, total) => `${done} de ${total} respuestas necesarias`,
  questionsHeading: "Siguientes preguntas",
  replyLabel: "Su respuesta",
  replyHint: "Responda en español o en inglés. Puede responder varias preguntas en un solo mensaje.",
  send: "Enviar",
  sending: "Leyendo su respuesta",
  skip: "Omitir",
  skipped: "Omitido",
  confirmYes: "Sí, es correcto",
  confirmOrType: "Si no es correcto, escriba abajo la respuesta correcta.",
  conflictEarlier: "Antes dijo",
  conflictLater: "Ahora dijo",
  optionalIntro: "Ya tenemos lo necesario. Estos datos opcionales ayudan a los huéspedes a decidir.",
  nothingToAdd: "No tengo nada más",
  anotherTitle: "¿Tiene otro tour para agregar?",
  anotherYes: "Agregar otro tour",
  anotherNo: "No, eso es todo",
  answersSoFar: (count) => `Sus respuestas hasta ahora (${count})`,
  change: "Cambiar",
  changeFor: (label) => `Cambiar ${label}`,
  couldNotRead: "No pude leer esa respuesta. Inténtelo de nuevo, con otras palabras si puede.",
  nothingFound: "No encontré una respuesta a estas preguntas en su mensaje.",

  errorMissingCredentials:
    "El servidor todavía no está configurado para usar el modelo de IA (faltan las credenciales de AWS). Sus respuestas están a salvo. Avise a quien administra esta aplicación.",
  errorBadRequest: "No se pudo enviar esa respuesta. Revísela e inténtelo de nuevo.",
  errorSession: "Esta entrevista guardada no corresponde a la versión actual. Empiece de nuevo para continuar.",
  errorModel: "El modelo de IA no respondió. Inténtelo de nuevo en un momento.",
  errorNetwork: "No hay conexión con el servidor. Revise su internet e inténtelo de nuevo.",
  errorTryAgain: "Algo salió mal. Inténtelo de nuevo.",

  reviewTitle: "Revise su ficha",
  reviewIntro: "Revise cada respuesta. No se exporta nada hasta que usted apruebe.",
  operatorHeading: "Su negocio",
  tourHeading: (n, name) => (name ? `Tour ${n}: ${name}` : `Tour ${n}`),
  approve: "Aprobar mi ficha",
  approvedTitle: "Aprobada",
  approvedIntro: "Su ficha está lista. Cópiela o descárguela abajo.",
  approvedChangeNote: "Si cambia una respuesta, tendrá que aprobar de nuevo antes de exportar.",

  exportTitle: "Exportar",
  exportJsonTitle: "Datos (JSON)",
  exportJsonNote: "Todas las respuestas aprobadas, para un programador u otra herramienta.",
  exportMarkdownTitle: "Ficha (Markdown)",
  exportMarkdownNote: "Una ficha por tour, para un sitio web o un sitio de reservas.",
  exportWhatsAppTitle: "Texto para WhatsApp",
  exportWhatsAppNote: "Texto simple. Péguelo en un chat.",
  exportJsonLdTitle: "Datos para buscadores (JSON-LD)",
  exportJsonLdNote: "schema.org TouristTrip, para buscadores. Péguelo en su sitio web.",
  exportBlocked: "La ficha cambió después de aprobarla. Apruébela de nuevo para exportar.",
  copy: "Copiar",
  copied: "Copiado",
  copyFailed: "No se pudo copiar. Seleccione el texto y cópielo a mano.",
  download: "Descargar",
  preview: "Ver texto",
};

export const STRINGS: Record<Lang, Strings> = { en, es };
