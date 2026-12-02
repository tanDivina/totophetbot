import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import {
  AnthropicProvider,
  DEFAULT_ANTHROPIC_MAX_TOKENS,
  DEFAULT_ANTHROPIC_MODEL,
  ProviderError,
  SERVER_SIDE_FALLBACK_BETA,
} from "../src/providers/index.js";
import type { AnthropicSender, ToolRequest } from "../src/providers/index.js";

// No test here opens a socket. The SDK client is replaced by a stub, and the provider reads its
// settings from an explicit `env` object, so the real environment never leaks into a test.

type Create = AnthropicSender["beta"]["messages"]["create"];
type Params = Parameters<Create>[0];
type Reply = Awaited<ReturnType<Create>>;

const request: ToolRequest = {
  system: "Extract fields.",
  messages: [
    { role: "user", content: "We start at 6" },
    { role: "assistant", content: "Morning or evening?" },
    { role: "user", content: "Morning" },
  ],
  tool: {
    name: "record_extraction",
    description: "Record the extraction",
    inputSchema: {
      type: "object",
      properties: { proposals: { type: "array", items: { type: "string" } } },
      required: ["proposals"],
      additionalProperties: false,
    },
  },
};

const toolUse = (input: unknown, name = "record_extraction") => ({ type: "tool_use", id: "toolu_1", name, input });
const text = (value: string) => ({ type: "text", text: value, citations: null });
const fallbackBlock = { type: "fallback", from: { model: "claude-opus-5-5" }, to: { model: "other" }, trigger: {} };

function reply(content: unknown[], extra: Record<string, unknown> = {}): Reply {
  return {
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    content,
    stop_reason: "end_turn",
    stop_details: null,
    stop_sequence: null,
    ...extra,
  } as unknown as Reply;
}

function stub(result: Reply | Error) {
  const create = vi.fn(async (_params: Params): Promise<Reply> => {
    if (result instanceof Error) throw result;
    return result;
  });
  const client: AnthropicSender = { beta: { messages: { create } } };
  return { client, create };
}

/** The request body the provider sent, as a plain record for checks on absent keys. */
const sent = (create: ReturnType<typeof stub>["create"]) => create.mock.calls[0]![0] as unknown as Record<string, unknown>;

const provider = (client: AnthropicSender, env: Record<string, string> = {}) => new AnthropicProvider({ client, env });

describe("AnthropicProvider.callTool", () => {
  it("returns the tool input object the SDK parsed", async () => {
    const { client } = stub(reply([toolUse({ proposals: ["a"] })], { stop_reason: "tool_use" }));
    expect(await provider(client).callTool(request)).toEqual({ ok: true, input: { proposals: ["a"] } });
  });

  it("sends tool_choice auto, a strict tool, the fallback beta, effort low and the defaults", async () => {
    const { client, create } = stub(reply([toolUse({ proposals: [] })], { stop_reason: "tool_use" }));
    await provider(client).callTool(request);

    const body = sent(create);
    expect(body["model"]).toBe("claude-opus-5-5");
    expect(body["max_tokens"]).toBe(16000);
    expect(body["tool_choice"]).toEqual({ type: "auto" });
    expect(body["tools"]).toEqual([
      {
        name: "record_extraction",
        description: "Record the extraction",
        input_schema: request.tool.inputSchema,
        strict: true,
      },
    ]);
    expect(body["betas"]).toEqual(["server-side-fallback-2026-07-01"]);
    expect(body["fallbacks"]).toBe("default");
    expect(body["output_config"]).toEqual({ effort: "low" });
    expect(body["messages"]).toEqual([
      { role: "user", content: "We start at 6" },
      { role: "assistant", content: "Morning or evening?" },
      { role: "user", content: "Morning" },
    ]);
  });

  it("tells the model to answer only by calling the tool", async () => {
    const { client, create } = stub(reply([toolUse({})], { stop_reason: "tool_use" }));
    await provider(client).callTool(request);
    const system = sent(create)["system"] as string;
    expect(system.startsWith("Extract fields.")).toBe(true);
    expect(system).toContain('Answer only by calling the tool "record_extraction"');
  });

  it("never sends temperature, top_p, top_k or thinking, even when the request has a temperature", async () => {
    const { client, create } = stub(reply([toolUse({})], { stop_reason: "tool_use" }));
    await provider(client).callTool({ ...request, temperature: 0.7 });
    const keys = Object.keys(sent(create));
    for (const forbidden of ["temperature", "top_p", "top_k", "thinking"]) expect(keys).not.toContain(forbidden);
  });

  it("uses maxTokens from the request", async () => {
    const { client, create } = stub(reply([toolUse({})], { stop_reason: "tool_use" }));
    await provider(client).callTool({ ...request, maxTokens: 500 });
    expect(sent(create)["max_tokens"]).toBe(500);
  });

  it("finds the tool call after a text block", async () => {
    const { client } = stub(reply([text("Sure."), toolUse({ skips: [] })], { stop_reason: "tool_use" }));
    expect(await provider(client).callTool(request)).toEqual({ ok: true, input: { skips: [] } });
  });

  it("returns no-tool-call when the reply has no tool_use block", async () => {
    const { client } = stub(reply([text("I cannot do that.")]));
    expect(await provider(client).callTool(request)).toEqual({ ok: false, reason: "no-tool-call" });
  });

  it("returns no-tool-call when the tool name is not the requested one", async () => {
    const { client } = stub(reply([toolUse({}, "other_tool")], { stop_reason: "tool_use" }));
    expect(await provider(client).callTool(request)).toEqual({ ok: false, reason: "no-tool-call" });
  });

  it("uses only what follows the last fallback block", async () => {
    const stale = stub(reply([toolUse({ from: "refused model" }), fallbackBlock, toolUse({ from: "fallback" })]));
    expect(await provider(stale.client).callTool(request)).toEqual({ ok: true, input: { from: "fallback" } });

    const none = stub(reply([toolUse({ from: "refused model" }), fallbackBlock, text("done")]));
    expect(await provider(none.client).callTool(request)).toEqual({ ok: false, reason: "no-tool-call" });
  });

  it("maps a refusal to an error that names the category and never the text", async () => {
    const { client } = stub(
      reply([text("secret answer text"), toolUse({ proposals: ["secret"] })], {
        stop_reason: "refusal",
        stop_details: { type: "refusal", category: "cyber", explanation: "secret explanation" },
      }),
    );
    const result = await provider(client).callTool(request);
    expect(result).toEqual({ ok: false, reason: "provider-error", detail: "refusal:cyber" });
    expect(JSON.stringify(result)).not.toContain("secret");
  });

  it("names a refusal without a category as unspecified", async () => {
    const { client } = stub(reply([], { stop_reason: "refusal", stop_details: null }));
    expect(await provider(client).callTool(request)).toEqual({
      ok: false,
      reason: "provider-error",
      detail: "refusal:unspecified",
    });
  });

  it("checks stop_reason before content: a cut-off tool call is an error", async () => {
    const { client } = stub(reply([toolUse({ proposals: [] })], { stop_reason: "max_tokens" }));
    expect(await provider(client).callTool(request)).toEqual({
      ok: false,
      reason: "provider-error",
      detail: "max-tokens",
    });
  });

  const failures: [detail: string, error: Error][] = [
    ["rate-limit", new Anthropic.RateLimitError(429, {}, "secret answer text", new Headers())],
    ["authentication", new Anthropic.AuthenticationError(401, {}, "secret answer text", new Headers())],
    ["bad-request", new Anthropic.BadRequestError(400, {}, "secret answer text", new Headers())],
    ["connection", new Anthropic.APIConnectionError({ message: "secret answer text" })],
    ["api-error", new Anthropic.InternalServerError(500, {}, "secret answer text", new Headers())],
    ["unexpected", new Error("secret answer text")],
  ];

  it.each(failures)("maps a %s error to provider-error without leaking its text", async (detail, error) => {
    const { client } = stub(error);
    const result = await provider(client).callTool(request);
    expect(result).toEqual({ ok: false, reason: "provider-error", detail });
    expect(JSON.stringify(result)).not.toContain("secret");
  });
});

describe("AnthropicProvider.complete", () => {
  it("joins the text blocks, skips other blocks, and sends no tools", async () => {
    const { client, create } = stub(
      reply([{ type: "thinking", thinking: "hmm", signature: "s" }, text("Where do "), text("guests meet you?")]),
    );
    const out = await provider(client).complete({
      system: "Reword.",
      messages: [{ role: "user", content: "meeting point" }],
    });
    expect(out).toBe("Where do guests meet you?");

    const body = sent(create);
    expect(body["system"]).toBe("Reword.");
    expect(body["messages"]).toEqual([{ role: "user", content: "meeting point" }]);
    expect(body["model"]).toBe("claude-opus-5-5");
    expect(body["max_tokens"]).toBe(16000);
    expect(body["output_config"]).toEqual({ effort: "low" });
    const keys = Object.keys(body);
    for (const absent of ["tools", "tool_choice", "temperature", "top_p", "top_k", "thinking"]) {
      expect(keys).not.toContain(absent);
    }
  });

  it("uses maxTokens from the request", async () => {
    const { client, create } = stub(reply([text("ok")]));
    await provider(client).complete({ system: "s", messages: [{ role: "user", content: "x" }], maxTokens: 100 });
    expect(sent(create)["max_tokens"]).toBe(100);
  });

  it("throws ProviderError when the client fails, without leaking the error text", async () => {
    const { client } = stub(new Anthropic.RateLimitError(429, {}, "secret answer text", new Headers()));
    const error = await provider(client)
      .complete({ system: "s", messages: [{ role: "user", content: "x" }] })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect((error as Error).message).toBe("Anthropic rate limit reached");
  });

  it("throws ProviderError on a refusal, naming the category and not the text", async () => {
    const { client } = stub(
      reply([text("secret answer text")], {
        stop_reason: "refusal",
        stop_details: { type: "refusal", category: "bio", explanation: "secret explanation" },
      }),
    );
    const error = await provider(client)
      .complete({ system: "s", messages: [{ role: "user", content: "x" }] })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect((error as Error).message).toContain("bio");
    expect((error as Error).message).not.toContain("secret");
  });

  it("throws ProviderError when no text comes back", async () => {
    const { client } = stub(reply([]));
    await expect(
      provider(client).complete({ system: "s", messages: [{ role: "user", content: "x" }] }),
    ).rejects.toBeInstanceOf(ProviderError);
  });
});

describe("AnthropicProvider settings", () => {
  it("has the documented defaults", () => {
    expect(DEFAULT_ANTHROPIC_MODEL).toBe("claude-opus-5-5");
    expect(DEFAULT_ANTHROPIC_MAX_TOKENS).toBe(16000);
    expect(SERVER_SIDE_FALLBACK_BETA).toBe("server-side-fallback-2026-07-01");
    const p = provider(stub(reply([])).client);
    expect(p.model).toBe("claude-opus-5-5");
    expect(p.effort).toBe("low");
  });

  it("reads the model and effort from the environment and sends them", async () => {
    const { client, create } = stub(reply([toolUse({})], { stop_reason: "tool_use" }));
    const p = provider(client, { ANTHROPIC_MODEL: "claude-sonnet-5-5", ANTHROPIC_EFFORT: "high" });
    expect(p.model).toBe("claude-sonnet-5-5");
    expect(p.effort).toBe("high");

    await p.callTool(request);
    const body = sent(create);
    expect(body["model"]).toBe("claude-sonnet-5-5");
    expect(body["output_config"]).toEqual({ effort: "high" });
  });

  it("accepts medium, and ignores an unknown effort or a blank model", () => {
    const { client } = stub(reply([]));
    expect(provider(client, { ANTHROPIC_EFFORT: "medium" }).effort).toBe("medium");
    expect(provider(client, { ANTHROPIC_EFFORT: "extreme" }).effort).toBe("low");
    expect(provider(client, { ANTHROPIC_MODEL: "  " }).model).toBe("claude-opus-5-5");
  });

  it("lets constructor options win over the environment", () => {
    const { client } = stub(reply([]));
    const p = new AnthropicProvider({
      client,
      model: "custom-model",
      effort: "medium",
      env: { ANTHROPIC_MODEL: "from-env", ANTHROPIC_EFFORT: "high" },
    });
    expect(p.model).toBe("custom-model");
    expect(p.effort).toBe("medium");
  });

  it("builds the default SDK client from the key in env without any network call", () => {
    // The key here is a placeholder. The client only stores it until a request is made.
    expect(() => new AnthropicProvider({ env: { ANTHROPIC_API_KEY: "test-key" } })).not.toThrow();
  });
});
