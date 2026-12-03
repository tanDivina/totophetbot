import {
  extract,
  pickText,
  type ExtractOptions,
  type ExtractOutcome,
  type LoadedSchema,
  type ModelProvider,
  type Session,
} from "@totophetbot/skeleton";
import { languageOf } from "./language.js";
import { EXTRACTION_TEMPLATE_EN, LANGUAGE_NAME_EN } from "./prompts/en.js";
import { EXTRACTION_TEMPLATE_ES, LANGUAGE_NAME_ES } from "./prompts/es.js";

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

/** The app's part of the extraction system text, in the session language. Field paths and titles only. */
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

/** A provider that adds the app prompt after the skeleton's system text on every `callTool`. */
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
