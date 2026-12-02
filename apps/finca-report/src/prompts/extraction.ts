import {
  extract,
  pickText,
  type ExtractOptions,
  type ExtractOutcome,
  type LoadedSchema,
  type ModelProvider,
  type Session,
} from "@totophetbot/skeleton";
import { isIsoDate, languageOf } from "../labels.js";
import { EXTRACTION_TEMPLATE_EN, LANGUAGE_NAME_EN, referenceDateEn } from "./en.js";
import { EXTRACTION_TEMPLATE_ES, LANGUAGE_NAME_ES, referenceDateEs } from "./es.js";
import { fieldName } from "./fields.js";

const TEMPLATES: Record<string, string> = {
  es: EXTRACTION_TEMPLATE_ES,
  en: EXTRACTION_TEMPLATE_EN,
};

const LANGUAGE_NAMES = { es: LANGUAGE_NAME_ES, en: LANGUAGE_NAME_EN } as const;
const REFERENCE_DATE = { es: referenceDateEs, en: referenceDateEn } as const;

function render(template: string, slots: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => slots[key] ?? "");
}

/**
 * The app's part of the extraction system text, in the session language. The language is resolved
 * with `pickText`, so a regional tag such as "es-PA" gets the Spanish prompt. It lists field paths
 * and field names only, never answer text.
 *
 * `today` is the date the skin passes in (`YYYY-MM-DD`) so that "ayer" can become a full date.
 * It is never read from the clock here. A value that is not a real date is ignored, and the prompt
 * then tells the model not to turn a spoken day into a date.
 */
export function extractionPrompt(session: Session, schema: LoadedSchema, today?: string): string {
  const lang = languageOf(session.language);
  const fields = schema
    .fields(session)
    .map((info) => `- ${info.path}: ${fieldName(info.path, lang)}`)
    .join("\n");
  const reference = today !== undefined && isIsoDate(today) ? today : undefined;
  return render(pickText<string>(TEMPLATES, session.language), {
    language: LANGUAGE_NAMES[lang],
    referenceDate: REFERENCE_DATE[lang](reference),
    fields,
  });
}

/**
 * A provider that adds the app prompt after the skeleton's own system text on every `callTool`.
 * Free-text `complete` calls pass through unchanged. The skeleton extractor stays as it is: this
 * wraps the provider it is given.
 */
export function withExtractionPrompt(provider: ModelProvider, prompt: string): ModelProvider {
  return {
    callTool: (request) => provider.callTool({ ...request, system: `${request.system}\n\n${prompt}` }),
    complete: (request) => provider.complete(request),
  };
}

export interface FincaExtractOptions extends ExtractOptions {
  /** The device date as `YYYY-MM-DD`, chosen by the skin. Needed to read "hoy" or "ayer". */
  today?: string;
}

/** The skeleton extractor, with this app's Spanish or English prompt added to the system text. */
export function extractReply(options: FincaExtractOptions): Promise<ExtractOutcome> {
  const { today, ...rest } = options;
  const prompt = extractionPrompt(rest.session, rest.schema, today);
  return extract({ ...rest, provider: withExtractionPrompt(rest.provider, prompt) });
}
