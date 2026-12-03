// Field labels and fixed phrases per language. The card builder, the review screen and the
// error messages use these for everything the code writes itself. Free-text values from the
// person are never translated.
export type Lang = "en" | "es";
export const LANGS: readonly Lang[] = ["en", "es"];

export interface Labels {
  // Language pick
  chooseLanguage: string;
  english: string;
  spanish: string;
  // Card headings and field labels
  dishName: string;
  taughtBy: string;
  taughtWhen: string;
  servings: string;
  ingredients: string;
  steps: string;
  story: string;
  madeWhen: string;
  tips: string;
  photoCaption: string;
  // Review and interview phrases
  summaryTitle: string;
  skipped: string;
  skip: string;
  approve: string;
  change: string;
  exportCard: string;
  exportJson: string;
  // Error messages
  errorProviderNotConfigured: string;
  errorAnswerNotSaved: string;
  errorApprovalRequired: string;
  errorChangedSinceApproval: string;
}

export const LABELS: Record<Lang, Labels> = {
  en: {
    chooseLanguage: "Choose a language",
    english: "English",
    spanish: "Spanish",
    dishName: "Dish",
    taughtBy: "Taught by",
    taughtWhen: "Taught when",
    servings: "Servings",
    ingredients: "Ingredients",
    steps: "Steps",
    story: "The story",
    madeWhen: "Made when",
    tips: "Tips",
    photoCaption: "Photo caption",
    summaryTitle: "Please check your recipe",
    skipped: "skipped",
    skip: "Skip",
    approve: "Approve",
    change: "Change",
    exportCard: "Recipe card",
    exportJson: "JSON",
    errorProviderNotConfigured:
      "The model provider is not configured. The interview has not started.",
    errorAnswerNotSaved: "Your answer was not saved. The previous answer is unchanged.",
    errorApprovalRequired: "Approval is required before exporting.",
    errorChangedSinceApproval:
      "The recipe changed since it was approved. Please approve it again before exporting.",
  },
  es: {
    chooseLanguage: "Elige un idioma",
    english: "Inglés",
    spanish: "Español",
    dishName: "Plato",
    taughtBy: "Enseñado por",
    taughtWhen: "Enseñado cuando",
    servings: "Porciones",
    ingredients: "Ingredientes",
    steps: "Pasos",
    story: "La historia",
    madeWhen: "Cuándo se hace",
    tips: "Consejos",
    photoCaption: "Pie de foto",
    summaryTitle: "Por favor revisa tu receta",
    skipped: "omitido",
    skip: "Omitir",
    approve: "Aprobar",
    change: "Cambiar",
    exportCard: "Tarjeta de receta",
    exportJson: "JSON",
    errorProviderNotConfigured:
      "El proveedor del modelo no está configurado. La entrevista no ha empezado.",
    errorAnswerNotSaved: "Tu respuesta no se guardó. La respuesta anterior no cambió.",
    errorApprovalRequired: "Se necesita aprobación antes de exportar.",
    errorChangedSinceApproval:
      "La receta cambió después de aprobarla. Por favor apruébala de nuevo antes de exportar.",
  },
};

export function labelsFor(lang: Lang): Labels {
  return LABELS[lang];
}
