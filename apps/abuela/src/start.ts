import {
  ProviderConfigError,
  createProviderFromEnv,
  createSession,
  type LoadedSchema,
  type ModelProvider,
  type Session,
} from "@totophetbot/skeleton";
import { labelsFor, type Lang } from "./labels.js";
import { isChosenLanguage } from "./language.js";

export type StartResult =
  | { ok: true; language: Lang; session: Session; provider: ModelProvider }
  | { ok: false; reason: "no-language" }
  // The language stays chosen so the screen can keep showing it. No session is created.
  | { ok: false; reason: "provider-not-configured"; language: Lang; message: string };

/**
 * Start an interview. No session exists until a language is picked (R1.3). The provider is
 * created only through `createProviderFromEnv()` (R1.6). If that throws `ProviderConfigError`,
 * the interview does not start and the chosen language is returned with the error message (R1.7).
 */
export function startInterview(
  schema: LoadedSchema,
  language: unknown,
  env: Record<string, string | undefined> = process.env,
): StartResult {
  if (!isChosenLanguage(language)) return { ok: false, reason: "no-language" };
  let provider: ModelProvider;
  try {
    provider = createProviderFromEnv(env);
  } catch (error) {
    if (error instanceof ProviderConfigError) {
      return {
        ok: false,
        reason: "provider-not-configured",
        language,
        message: labelsFor(language).errorProviderNotConfigured,
      };
    }
    throw error;
  }
  return { ok: true, language, session: createSession(schema, { language }), provider };
}
