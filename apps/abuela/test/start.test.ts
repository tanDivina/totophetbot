import { readFileSync } from "node:fs";
import { AnthropicProvider, BedrockProvider, loadSchema } from "@totophetbot/skeleton";
import { describe, expect, it } from "vitest";
import { startInterview } from "../src/start.js";

const schema = loadSchema(
  JSON.parse(readFileSync(new URL("../schema.json", import.meta.url), "utf8")) as unknown,
);

// The skeleton's createProviderFromEnv reads MODEL_PROVIDER, ANTHROPIC_API_KEY and AWS_REGION.
// It has no fake option. Building a provider opens no socket, so the success path is testable.
describe("startInterview (R1.2, R1.3, R1.6, R1.7)", () => {
  it("starts with the Anthropic provider when MODEL_PROVIDER is unset and a key is set", () => {
    const result = startInterview(schema, "es", { ANTHROPIC_API_KEY: "test-key" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.language).toBe("es");
    expect(result.session.language).toBe("es");
    expect(result.provider).toBeInstanceOf(AnthropicProvider);
  });

  it("starts with the Bedrock provider when MODEL_PROVIDER=bedrock", () => {
    const result = startInterview(schema, "en", { MODEL_PROVIDER: "bedrock", AWS_REGION: "us-east-1" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.provider).toBeInstanceOf(BedrockProvider);
  });

  it("does not start and keeps the language when the provider is not configured", () => {
    const result = startInterview(schema, "es", {});
    expect(result).toMatchObject({ ok: false, reason: "provider-not-configured", language: "es" });
  });

  it("does not start and keeps the language for an unknown MODEL_PROVIDER", () => {
    const result = startInterview(schema, "en", { MODEL_PROVIDER: "fake" });
    expect(result).toMatchObject({ ok: false, reason: "provider-not-configured", language: "en" });
  });

  it("does not start without a chosen language", () => {
    expect(startInterview(schema, undefined, { ANTHROPIC_API_KEY: "test-key" })).toEqual({
      ok: false,
      reason: "no-language",
    });
  });
});
