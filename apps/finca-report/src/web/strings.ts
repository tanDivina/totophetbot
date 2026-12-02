import type { Lang } from "../labels.js";
import type { Topic } from "./flow.js";

// Fixed words of the web skin, one table per language. The interview questions and the report come
// from the schema hints, the prompts and the export templates, not from here. The microphone
// notices come from src/voice/messages.ts. Both tables must have the same keys, which the type
// and test/web-strings.test.ts check.

export interface AnotherText {
  title: string;
  yes: string;
  no: string;
}

export interface Strings {
  appName: string;
  loading: string;
  startOver: string;
  startOverConfirm: string;
  startOverCancel: string;
  language: string;
  privacyNote: string;

  // Start screen
  startTitle: string;
  startIntro: string;
  startDateLabel: string;
  startDateHelp: string;
  startLanguageLabel: string;
  startButton: string;
  /** Name of the source of the proposed report date. Shown to the model as a document name only. */
  dateSource: string;

  // Interview
  progress: (done: number, total: number) => string;
  questionsHeading: string;
  optionalHeading: string;
  replyLabel: string;
  replyHint: string;
  send: string;
  sending: string;
  skip: string;
  skipped: string;
  confirmYes: string;
  confirmOrType: string;
  dateProposal: (date: string) => string;
  confirmDateYes: string;
  confirmDateOrType: string;
  conflictEarlier: string;
  conflictLater: string;
  nothingToAdd: string;
  another: (topic: Topic, plotName?: string) => AnotherText;
  answersSoFar: (count: number) => string;
  change: string;
  changeFor: (label: string) => string;
  couldNotRead: string;
  nothingFound: string;

  // Microphone
  micStart: string;
  micStop: string;
  micListening: string;
  voiceTag: (tag: string) => string;

  // Errors, by the code the server route returns
  errorMissingCredentials: string;
  errorBadRequest: string;
  errorSession: string;
  errorModel: string;
  errorNetwork: string;
  errorRateLimited: string;
  errorTooManyTurns: string;
  errorTryAgain: string;

  // Review
  reviewTitle: string;
  reviewIntro: string;
  sectionDay: string;
  sectionPests: string;
  sectionWorkers: string;
  sectionInputs: string;
  sectionNotes: string;
  plotHeading: (n: number, name?: string) => string;
  harvestBlock: (n: number, numbered: boolean) => string;
  pestItem: (n: number) => string;
  workerItem: (n: number) => string;
  inputItem: (n: number) => string;
  approve: string;
  approvedTitle: string;
  approvedIntro: string;
  approvedChangeNote: string;

  // Export
  exportTitle: string;
  exportWhatsAppTitle: string;
  exportWhatsAppNote: string;
  exportMarkdownTitle: string;
  exportMarkdownNote: string;
  exportJsonTitle: string;
  exportJsonNote: string;
  exportBlocked: string;
  copy: string;
  copied: string;
  copyFailed: string;
  download: string;
  preview: string;
}

const es: Strings = {
  appName: "Informe de finca",
  loading: "Cargando",
  startOver: "Empezar de nuevo",
  startOverConfirm: "Sí, borrar este informe",
  startOverCancel: "Conservarlo",
  language: "Idioma",
  privacyNote: "Sus respuestas se quedan en este navegador. El servidor lee cada respuesta una vez y no guarda nada.",

  startTitle: "Cuéntenos cómo le fue en la finca",
  startIntro:
    "Le hacemos unas preguntas cortas sobre su día de trabajo. Usted responde hablando o escribiendo, y al final le damos un informe con la fecha.",
  startDateLabel: "Día del informe",
  startDateHelp: "El día en que se hizo el trabajo. Puede ser hoy o un día pasado.",
  startLanguageLabel: "Idioma de las preguntas",
  startButton: "Empezar",
  dateSource: "Fecha elegida en la pantalla de inicio",

  progress: (done, total) => `${done} de ${total} respuestas necesarias`,
  questionsHeading: "Siguientes preguntas",
  optionalHeading: "Preguntas opcionales",
  replyLabel: "Su respuesta",
  replyHint: "Puede hablar o escribir. Puede responder varias preguntas a la vez.",
  send: "Enviar",
  sending: "Leyendo",
  skip: "Omitir",
  skipped: "Omitido",
  confirmYes: "Sí, es correcto",
  confirmOrType: "Si no es correcto, diga o escriba la respuesta correcta.",
  dateProposal: (date) => `Fecha del informe: ${date}. ¿Es el día en que se hizo el trabajo?`,
  confirmDateYes: "Sí, es ese día",
  confirmDateOrType: "Si fue otro día, diga o escriba la fecha correcta.",
  conflictEarlier: "Antes dijo",
  conflictLater: "Ahora dijo",
  nothingToAdd: "No tengo nada que agregar",
  another: (topic, plotName) => {
    const no = "No, eso es todo";
    switch (topic) {
      case "plot":
        return { title: "¿Visitó otro lote?", yes: "Sí, otro lote", no };
      case "harvest":
        return {
          title: plotName ? `¿Cosechó algo más en ${plotName}?` : "¿Cosechó algo más en este lote?",
          yes: "Sí, otra cosecha",
          no,
        };
      case "worker":
        return { title: "¿Trabajó otra persona hoy?", yes: "Sí, otra persona", no };
      case "pest":
        return { title: "¿Vio otra plaga o enfermedad?", yes: "Sí, otra más", no };
      case "input":
        return { title: "¿Usó otro insumo?", yes: "Sí, otro insumo", no };
    }
  },
  answersSoFar: (count) => `Sus respuestas hasta ahora (${count})`,
  change: "Cambiar",
  changeFor: (label) => `Cambiar ${label}`,
  couldNotRead: "No pude leer esa respuesta. Inténtelo de nuevo, con otras palabras si puede.",
  nothingFound: "No encontré una respuesta a estas preguntas en su mensaje.",

  micStart: "Hablar",
  micStop: "Parar",
  micListening: "Escuchando. Toque el micrófono para parar.",
  voiceTag: (tag) => `Idioma de voz: ${tag}`,

  errorMissingCredentials:
    "El servidor todavía no está conectado al modelo de IA (falta la clave). Sus respuestas están a salvo. Avise a quien administra esta aplicación.",
  errorBadRequest: "No se pudo enviar esa respuesta. Revísela e inténtelo de nuevo.",
  errorSession: "Este informe guardado no corresponde a la versión actual. Empiece de nuevo para continuar.",
  errorModel: "El modelo de IA no respondió. Inténtelo de nuevo en un momento.",
  errorNetwork: "No hay conexión con el servidor. Revise su internet e inténtelo de nuevo.",
  errorRateLimited: "Hay muchos mensajes en poco tiempo. Espere un momento e inténtelo de nuevo.",
  errorTooManyTurns:
    "Esta entrevista llegó al largo permitido en una sola sesión. Revise y exporte lo que tiene, o empiece una nueva.",
  errorTryAgain: "Algo salió mal. Inténtelo de nuevo.",

  reviewTitle: "Revise su informe",
  reviewIntro: "Revise las respuestas de cada lote. No se exporta nada hasta que usted apruebe.",
  sectionDay: "El día",
  sectionPests: "Plagas y enfermedades",
  sectionWorkers: "Personal",
  sectionInputs: "Insumos",
  sectionNotes: "Problemas y próximas acciones",
  plotHeading: (n, name) => (name ? `Lote ${n}: ${name}` : `Lote ${n}`),
  harvestBlock: (n, numbered) => (numbered ? `Cosecha ${n}` : "Cosecha"),
  pestItem: (n) => `Plaga o enfermedad ${n}`,
  workerItem: (n) => `Persona ${n}`,
  inputItem: (n) => `Insumo ${n}`,
  approve: "Aprobar mi informe",
  approvedTitle: "Informe aprobado",
  approvedIntro: "Su informe está listo. Cópielo o descárguelo abajo.",
  approvedChangeNote: "Si cambia una respuesta, tendrá que aprobar de nuevo antes de exportar.",

  exportTitle: "Exportar",
  exportWhatsAppTitle: "Texto para WhatsApp",
  exportWhatsAppNote: "Texto corto. Cópielo y péguelo en un chat.",
  exportMarkdownTitle: "Informe de campo (Markdown)",
  exportMarkdownNote: "El informe completo, con una sección por lote y los totales del día.",
  exportJsonTitle: "Datos (JSON)",
  exportJsonNote: "Todas las respuestas aprobadas, para otra herramienta.",
  exportBlocked: "El informe cambió después de aprobarlo. Apruébelo de nuevo para exportar.",
  copy: "Copiar",
  copied: "Copiado",
  copyFailed: "No se pudo copiar. Seleccione el texto y cópielo a mano.",
  download: "Descargar",
  preview: "Ver texto",
};

const en: Strings = {
  appName: "Farm report",
  loading: "Loading",
  startOver: "Start over",
  startOverConfirm: "Yes, erase this report",
  startOverCancel: "Keep it",
  language: "Language",
  privacyNote: "Your answers stay in this browser. The server reads each reply once and keeps nothing.",

  startTitle: "Tell us how the day went on the farm",
  startIntro:
    "We ask a few short questions about your day of work. You answer by speaking or typing, and at the end you get a dated report.",
  startDateLabel: "Report day",
  startDateHelp: "The day the work was done. It can be today or an earlier day.",
  startLanguageLabel: "Language of the questions",
  startButton: "Start",
  dateSource: "Date chosen on the start screen",

  progress: (done, total) => `${done} of ${total} required answers`,
  questionsHeading: "Next questions",
  optionalHeading: "Optional questions",
  replyLabel: "Your reply",
  replyHint: "You can speak or type. You can answer several questions at once.",
  send: "Send",
  sending: "Reading",
  skip: "Skip",
  skipped: "Skipped",
  confirmYes: "Yes, that is right",
  confirmOrType: "If it is not right, say or type the correct answer.",
  dateProposal: (date) => `Report date: ${date}. Is this the day the work was done?`,
  confirmDateYes: "Yes, that day",
  confirmDateOrType: "If it was another day, say or type the correct date.",
  conflictEarlier: "Earlier you said",
  conflictLater: "Just now you said",
  nothingToAdd: "Nothing to add",
  another: (topic, plotName) => {
    const no = "No, that is all";
    switch (topic) {
      case "plot":
        return { title: "Did you visit another plot?", yes: "Yes, another plot", no };
      case "harvest":
        return {
          title: plotName ? `Did you harvest anything else in ${plotName}?` : "Did you harvest anything else in this plot?",
          yes: "Yes, another harvest",
          no,
        };
      case "worker":
        return { title: "Did anyone else work today?", yes: "Yes, another person", no };
      case "pest":
        return { title: "Did you see another pest or disease?", yes: "Yes, one more", no };
      case "input":
        return { title: "Did you use another input?", yes: "Yes, another input", no };
    }
  },
  answersSoFar: (count) => `Your answers so far (${count})`,
  change: "Change",
  changeFor: (label) => `Change ${label}`,
  couldNotRead: "I could not read that reply. Please try again, in other words if you can.",
  nothingFound: "I did not find an answer to these questions in your reply.",

  micStart: "Speak",
  micStop: "Stop",
  micListening: "Listening. Tap the microphone to stop.",
  voiceTag: (tag) => `Voice language: ${tag}`,

  errorMissingCredentials:
    "The server is not connected to the AI model yet (the key is missing). Your answers are safe. Please tell the person who runs this app.",
  errorBadRequest: "That reply could not be sent. Please check it and try again.",
  errorSession: "This saved report does not fit the current version. Start over to continue.",
  errorModel: "The AI model did not answer. Please try again in a moment.",
  errorNetwork: "No connection to the server. Check your internet and try again.",
  errorRateLimited: "That is a lot of messages in a short time. Please wait a moment and try again.",
  errorTooManyTurns:
    "This interview has reached the length we allow in one session. Please review and export what you have, or start a new one.",
  errorTryAgain: "Something went wrong. Please try again.",

  reviewTitle: "Review your report",
  reviewIntro: "Check the answers for each plot. Nothing is exported until you approve.",
  sectionDay: "The day",
  sectionPests: "Pests and diseases",
  sectionWorkers: "Workers",
  sectionInputs: "Inputs",
  sectionNotes: "Problems and next actions",
  plotHeading: (n, name) => (name ? `Plot ${n}: ${name}` : `Plot ${n}`),
  harvestBlock: (n, numbered) => (numbered ? `Harvest ${n}` : "Harvest"),
  pestItem: (n) => `Pest or disease ${n}`,
  workerItem: (n) => `Person ${n}`,
  inputItem: (n) => `Input ${n}`,
  approve: "Approve my report",
  approvedTitle: "Report approved",
  approvedIntro: "Your report is ready. Copy or download it below.",
  approvedChangeNote: "If you change an answer, you will approve again before exporting.",

  exportTitle: "Export",
  exportWhatsAppTitle: "WhatsApp text",
  exportWhatsAppNote: "Short text. Copy it and paste it into a chat.",
  exportMarkdownTitle: "Field report (Markdown)",
  exportMarkdownNote: "The full report, with one section per plot and the day totals.",
  exportJsonTitle: "Data (JSON)",
  exportJsonNote: "Every approved answer, for another tool.",
  exportBlocked: "The report changed after approval. Approve it again to export.",
  copy: "Copy",
  copied: "Copied",
  copyFailed: "Copy did not work. Select the text and copy it by hand.",
  download: "Download",
  preview: "Show text",
};

export const STRINGS: Record<Lang, Strings> = { es, en };
