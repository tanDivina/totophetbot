import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AnthropicProvider,
  BedrockProvider,
  ProviderConfigError,
  createProviderFromEnv,
  type ProviderEnv,
} from "../src/providers/index.js";

// The key below is a placeholder. Building a provider makes no network call.
const KEY = "test-key";

afterEach(() => {
  vi.unstubAllEnvs();
});

function catchError(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe("createProviderFromEnv", () => {
  it("returns the Anthropic provider when MODEL_PROVIDER is unset", () => {
    expect(createProviderFromEnv({ ANTHROPIC_API_KEY: KEY })).toBeInstanceOf(AnthropicProvider);
  });

  it("returns the Anthropic provider for 'anthropic', whatever the case or spacing", () => {
    expect(createProviderFromEnv({ MODEL_PROVIDER: "anthropic", ANTHROPIC_API_KEY: KEY })).toBeInstanceOf(
      AnthropicProvider,
    );
    expect(createProviderFromEnv({ MODEL_PROVIDER: " Anthropic ", ANTHROPIC_API_KEY: KEY })).toBeInstanceOf(
      AnthropicProvider,
    );
  });

  it("treats a blank MODEL_PROVIDER as unset", () => {
    expect(createProviderFromEnv({ MODEL_PROVIDER: "", ANTHROPIC_API_KEY: KEY })).toBeInstanceOf(AnthropicProvider);
  });

  it("passes the model and effort settings to the Anthropic provider", () => {
    const provider = createProviderFromEnv({
      ANTHROPIC_API_KEY: KEY,
      ANTHROPIC_MODEL: "claude-sonnet-5-5",
      ANTHROPIC_EFFORT: "medium",
    }) as AnthropicProvider;
    expect(provider.model).toBe("claude-sonnet-5-5");
    expect(provider.effort).toBe("medium");
  });

  it("returns the Bedrock provider for 'bedrock', without needing an Anthropic key", () => {
    expect(createProviderFromEnv({ MODEL_PROVIDER: "bedrock" })).toBeInstanceOf(BedrockProvider);
    expect(createProviderFromEnv({ MODEL_PROVIDER: "bedrock", AWS_REGION: "eu-west-1" })).toBeInstanceOf(
      BedrockProvider,
    );
  });

  const missingKey: ProviderEnv[] = [{}, { ANTHROPIC_API_KEY: "" }, { ANTHROPIC_API_KEY: "   " }, { MODEL_PROVIDER: "anthropic" }];

  it.each(missingKey)("throws a typed error when the Anthropic key is missing (%j)", (env) => {
    const error = catchError(() => createProviderFromEnv(env));
    expect(error).toBeInstanceOf(ProviderConfigError);
    expect((error as ProviderConfigError).code).toBe("missing-credentials");
    expect((error as ProviderConfigError).variable).toBe("ANTHROPIC_API_KEY");
    expect((error as ProviderConfigError).message).toContain("ANTHROPIC_API_KEY");
  });

  it("throws unknown-provider for any other MODEL_PROVIDER, without echoing it or the key", () => {
    const error = catchError(() => createProviderFromEnv({ MODEL_PROVIDER: "nope", ANTHROPIC_API_KEY: KEY }));
    expect(error).toBeInstanceOf(ProviderConfigError);
    expect((error as ProviderConfigError).code).toBe("unknown-provider");
    expect((error as ProviderConfigError).variable).toBe("MODEL_PROVIDER");
    expect((error as ProviderConfigError).message).not.toContain("nope");
    expect((error as ProviderConfigError).message).not.toContain(KEY);
  });

  it("reads process.env when no environment is given", () => {
    vi.stubEnv("MODEL_PROVIDER", "bedrock");
    expect(createProviderFromEnv()).toBeInstanceOf(BedrockProvider);

    vi.stubEnv("MODEL_PROVIDER", "anthropic");
    vi.stubEnv("ANTHROPIC_API_KEY", KEY);
    expect(createProviderFromEnv()).toBeInstanceOf(AnthropicProvider);
  });
});
