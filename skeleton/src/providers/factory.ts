import { AnthropicProvider } from "./anthropic.js";
import { BedrockProvider } from "./bedrock.js";
import type { ModelProvider } from "./types.js";

export type ProviderEnv = Readonly<Record<string, string | undefined>>;

export type ProviderConfigErrorCode = "missing-credentials" | "unknown-provider";

/**
 * Thrown by `createProviderFromEnv` when the environment does not name a usable provider.
 * The message names the variable to set and never holds a value.
 */
export class ProviderConfigError extends Error {
  readonly code: ProviderConfigErrorCode;
  /** The environment variable the person has to fix. */
  readonly variable: string;

  constructor(code: ProviderConfigErrorCode, variable: string, message: string) {
    super(message);
    this.name = "ProviderConfigError";
    this.code = code;
    this.variable = variable;
  }
}

const present = (value: string | undefined): value is string => value !== undefined && value.trim() !== "";

/**
 * Pick the model provider from environment variables.
 *
 * - `MODEL_PROVIDER` unset or `anthropic`: `AnthropicProvider`. Needs `ANTHROPIC_API_KEY`.
 * - `MODEL_PROVIDER=bedrock`: `BedrockProvider`. Credentials come from the standard AWS chain,
 *   which may be a profile or a role, so they are not checked here. Region: `AWS_REGION`, then
 *   `AWS_DEFAULT_REGION`.
 */
export function createProviderFromEnv(env: ProviderEnv = process.env): ModelProvider {
  const name = (env["MODEL_PROVIDER"] ?? "").trim().toLowerCase();

  if (name === "" || name === "anthropic") {
    if (!present(env["ANTHROPIC_API_KEY"])) {
      throw new ProviderConfigError(
        "missing-credentials",
        "ANTHROPIC_API_KEY",
        "ANTHROPIC_API_KEY is not set. Set it in the environment, or set MODEL_PROVIDER=bedrock to use Amazon Bedrock.",
      );
    }
    return new AnthropicProvider({ env });
  }

  if (name === "bedrock") {
    const region = [env["AWS_REGION"], env["AWS_DEFAULT_REGION"]].find(present)?.trim();
    return new BedrockProvider(region === undefined ? {} : { region });
  }

  throw new ProviderConfigError(
    "unknown-provider",
    "MODEL_PROVIDER",
    'MODEL_PROVIDER must be "anthropic" or "bedrock", or be left unset.',
  );
}
