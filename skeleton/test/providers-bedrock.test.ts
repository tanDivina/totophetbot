import { ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import type { ConverseCommandOutput } from "@aws-sdk/client-bedrock-runtime";
import { describe, expect, it, vi } from "vitest";
import {
  BedrockProvider,
  DEFAULT_BEDROCK_MODEL_ID,
  DEFAULT_BEDROCK_REGION,
  ProviderError,
} from "../src/providers/index.js";
import type { BedrockSender, ToolRequest } from "../src/providers/index.js";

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
    inputSchema: { type: "object", properties: { proposals: { type: "array" } } },
  },
};

function stub(result: unknown | Error) {
  const send = vi.fn(async (_command: ConverseCommand) => {
    if (result instanceof Error) throw result;
    return result as ConverseCommandOutput;
  });
  const client: BedrockSender = { send };
  return { client, send };
}

const sent = (send: ReturnType<typeof stub>["send"]) => {
  const command = send.mock.calls[0]![0];
  expect(command).toBeInstanceOf(ConverseCommand);
  return command.input;
};

const reply = (content: unknown[]) => ({ output: { message: { role: "assistant", content } }, $metadata: {} });

describe("BedrockProvider.callTool (R6.1)", () => {
  it("sends a Converse request with forced tool choice and the defaults", async () => {
    const { client, send } = stub(reply([{ toolUse: { toolUseId: "1", name: "record_extraction", input: { proposals: [] } } }]));
    const result = await new BedrockProvider({ client }).callTool(request);

    expect(result).toEqual({ ok: true, input: { proposals: [] } });
    const input = sent(send);
    expect(input.modelId).toBe("us.anthropic.claude-sonnet-4-6");
    expect(input.system).toEqual([{ text: "Extract fields." }]);
    expect(input.messages).toEqual([
      { role: "user", content: [{ text: "We start at 6" }] },
      { role: "assistant", content: [{ text: "Morning or evening?" }] },
      { role: "user", content: [{ text: "Morning" }] },
    ]);
    expect(input.inferenceConfig).toEqual({ maxTokens: 2048, temperature: 0 });
    expect(input.toolConfig).toEqual({
      tools: [
        {
          toolSpec: {
            name: "record_extraction",
            description: "Record the extraction",
            inputSchema: { json: request.tool.inputSchema },
          },
        },
      ],
      toolChoice: { any: {} },
    });
  });

  it("uses maxTokens and temperature from the request", async () => {
    const { client, send } = stub(reply([{ toolUse: { toolUseId: "1", name: "record_extraction", input: {} } }]));
    await new BedrockProvider({ client }).callTool({ ...request, maxTokens: 500, temperature: 0.3 });
    expect(sent(send).inferenceConfig).toEqual({ maxTokens: 500, temperature: 0.3 });
  });

  it("uses a custom model id", async () => {
    const { client, send } = stub(reply([{ toolUse: { toolUseId: "1", name: "record_extraction", input: {} } }]));
    const provider = new BedrockProvider({ client, modelId: "custom.model" });
    await provider.callTool(request);
    expect(provider.modelId).toBe("custom.model");
    expect(sent(send).modelId).toBe("custom.model");
  });

  it("finds the tool call after a text block", async () => {
    const { client } = stub(
      reply([{ text: "Sure." }, { toolUse: { toolUseId: "1", name: "record_extraction", input: { skips: [] } } }]),
    );
    expect(await new BedrockProvider({ client }).callTool(request)).toEqual({ ok: true, input: { skips: [] } });
  });

  it("returns no-tool-call when the reply has only text", async () => {
    const { client } = stub(reply([{ text: "I cannot do that." }]));
    expect(await new BedrockProvider({ client }).callTool(request)).toEqual({ ok: false, reason: "no-tool-call" });
  });

  it("returns no-tool-call when the tool name is not the requested one", async () => {
    const { client } = stub(reply([{ toolUse: { toolUseId: "1", name: "other_tool", input: {} } }]));
    expect(await new BedrockProvider({ client }).callTool(request)).toEqual({ ok: false, reason: "no-tool-call" });
  });

  it("returns no-tool-call when the output is missing", async () => {
    const { client } = stub({ $metadata: {} });
    expect(await new BedrockProvider({ client }).callTool(request)).toEqual({ ok: false, reason: "no-tool-call" });
  });

  it("returns provider-error when the client throws, without leaking the error text", async () => {
    const { client } = stub(new Error("secret answer text"));
    const result = await new BedrockProvider({ client }).callTool(request);
    expect(result).toEqual({ ok: false, reason: "provider-error" });
    expect(JSON.stringify(result)).not.toContain("secret");
  });
});

describe("BedrockProvider.complete", () => {
  it("returns joined text and sends no tool config", async () => {
    const { client, send } = stub(reply([{ text: "Where do " }, { text: "guests meet you?" }]));
    const text = await new BedrockProvider({ client }).complete({
      system: "Reword.",
      messages: [{ role: "user", content: "meeting point" }],
    });
    expect(text).toBe("Where do guests meet you?");
    const input = sent(send);
    expect(input.toolConfig).toBeUndefined();
    expect(input.inferenceConfig).toEqual({ maxTokens: 1024 });
    expect(input.messages).toEqual([{ role: "user", content: [{ text: "meeting point" }] }]);
  });

  it("throws ProviderError when the client fails, without leaking the error text", async () => {
    const { client } = stub(new Error("secret answer text"));
    const error = await new BedrockProvider({ client })
      .complete({ system: "s", messages: [{ role: "user", content: "x" }] })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect((error as Error).message).not.toContain("secret");
  });

  it("throws ProviderError when no text comes back", async () => {
    const { client } = stub(reply([]));
    await expect(
      new BedrockProvider({ client }).complete({ system: "s", messages: [{ role: "user", content: "x" }] }),
    ).rejects.toBeInstanceOf(ProviderError);
  });
});

describe("BedrockProvider construction", () => {
  it("has the documented defaults", () => {
    expect(DEFAULT_BEDROCK_MODEL_ID).toBe("us.anthropic.claude-sonnet-4-6");
    expect(DEFAULT_BEDROCK_REGION).toBe("us-east-1");
  });

  it("builds the default SDK client without credentials or network until a call is made", () => {
    // The SDK resolves credentials lazily, so construction needs none.
    expect(() => new BedrockProvider({ region: "eu-west-1" })).not.toThrow();
    expect(new BedrockProvider().modelId).toBe("us.anthropic.claude-sonnet-4-6");
  });
});
