import { ProviderConfigError, createProviderFromEnv, type ModelProvider } from "@totophetbot/skeleton";
import type { ApiError } from "./api.js";

// The one place the model routes get their provider. It is the skeleton's createProviderFromEnv,
// the same call the tour-onboarding turn route makes (see docs/model-providers.md): MODEL_PROVIDER
// picks Anthropic (the default) or Amazon Bedrock, and every key comes from environment variables.
// This file never takes a key as an argument and never logs a value.

export type ProviderResult = { ok: true; provider: ModelProvider } | { ok: false; error: ApiError };

/**
 * The model provider for this server, or the route error to send when the environment cannot
 * make one. The message of a `ProviderConfigError` names the variable to set and never holds a
 * value, so it is safe to send to the browser.
 */
export function providerFromEnv(env: Readonly<Record<string, string | undefined>>): ProviderResult {
  try {
    return { ok: true, provider: createProviderFromEnv(env) };
  } catch (error) {
    if (error instanceof ProviderConfigError) {
      return {
        ok: false,
        error: {
          code: error.code === "missing-credentials" ? "missing-credentials" : "internal",
          message: error.message,
        },
      };
    }
    // The error class only. The message could echo a setting.
    console.error("provider setup failed:", error instanceof Error ? error.name : "unknown error");
    return { ok: false, error: { code: "internal", message: "The model provider could not be set up." } };
  }
}
