import {
  extract,
  pickText,
  type ExtractOptions,
  type ExtractOutcome,
  type LoadedSchema,
  type ModelProvider,
  type Session,
} from "@totophetbot/skeleton";
import { languageOf } from "../labels.js";
import { EXTRACTION_TEMPLATE_EN, LANGUAGE_NAME_EN } from "./en.js";
import { EXTRACTION_TEMPLATE_ES, LANGUAGE_NAME_ES } from "./es.js";

const TEMPLATES: Record<string, string> = {
  en: EXTRACTION_TEMPLATE_EN,
  es: EXTRACTION_TEMPLATE_ES,
};

const LANGUAGE_NAMES: Record<string, string> = {
  en: LANGUAGE_NAME_EN,
  es: LANGUAGE_NAME_ES,
};

function render(template: string, slots: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => slots[key] ?? "");
}

/**
 * The app's part of the extraction system text, in the session language. The language is resolved
 * with `pickText`, so a regional tag such as "es-EC" gets the Spanish prompt. It lists field paths
 * and titles only, never answer text.
 */
export function extractionPrompt(session: Session, schema: LoadedSchema): string {
  const fields = schema
    .fields(session)
    .map((info) => `- ${info.path}: ${info.title ?? info.name}`)
    .join("\n");
  return render(pickText<string>(TEMPLATES, session.language), {
    language: LANGUAGE_NAMES[languageOf(session.language)] ?? LANGUAGE_NAME_EN,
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

/** The skeleton extractor, with this app's English or Spanish prompt added to the system text. */
export function extractReply(options: ExtractOptions): Promise<ExtractOutcome> {
  const prompt = extractionPrompt(options.session, options.schema);
  return extract({ ...options, provider: withExtractionPrompt(options.provider, prompt) });
}
