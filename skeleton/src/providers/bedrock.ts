import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ConverseCommandInput,
  type ConverseCommandOutput,
} from "@aws-sdk/client-bedrock-runtime";
import { ProviderError } from "./types.js";
import type { ChatMessage, ModelProvider, TextRequest, ToolRequest, ToolResult } from "./types.js";

export const DEFAULT_BEDROCK_MODEL_ID = "us.anthropic.claude-sonnet-4-6";
export const DEFAULT_BEDROCK_REGION = "us-east-1";
const DEFAULT_TOOL_MAX_TOKENS = 2048;
const DEFAULT_TEXT_MAX_TOKENS = 1024;

/** The one method of the SDK client that this provider uses. Lets tests pass a stub. */
export interface BedrockSender {
  send(command: ConverseCommand): Promise<ConverseCommandOutput>;
}

export interface BedrockProviderOptions {
  /** Default `us.anthropic.claude-sonnet-4-6`. */
  modelId?: string;
  /** Default `us-east-1`. Ignored when `client` is given. */
  region?: string;
  /** Replace the SDK client. Without it, one is built with the standard AWS credential chain. */
  client?: BedrockSender;
}

/** Claude on Amazon Bedrock through the Converse API. Credentials come from the standard AWS chain. */
export class BedrockProvider implements ModelProvider {
  readonly modelId: string;
  private readonly client: BedrockSender;

  constructor(options: BedrockProviderOptions = {}) {
    this.modelId = options.modelId ?? DEFAULT_BEDROCK_MODEL_ID;
    this.client =
      options.client ?? new BedrockRuntimeClient({ region: options.region ?? DEFAULT_BEDROCK_REGION });
  }

  async callTool(request: ToolRequest): Promise<ToolResult> {
    const input: ConverseCommandInput = {
      modelId: this.modelId,
      system: [{ text: request.system }],
      messages: toBedrockMessages(request.messages),
      inferenceConfig: {
        maxTokens: request.maxTokens ?? DEFAULT_TOOL_MAX_TOKENS,
        temperature: request.temperature ?? 0,
      },
      toolConfig: {
        tools: [
          {
            toolSpec: {
              name: request.tool.name,
              description: request.tool.description,
              // The SDK types this as a document type; a JSON Schema object is valid there.
              inputSchema: { json: request.tool.inputSchema as never },
            },
          },
        ],
        // Forces the model to call a tool. There is only one, so it is ours.
        toolChoice: { any: {} },
      },
    };

    let output: ConverseCommandOutput;
    try {
      output = await this.client.send(new ConverseCommand(input));
    } catch {
      // The error can echo request details, so it is dropped on purpose.
      return { ok: false, reason: "provider-error" };
    }

    for (const block of output.output?.message?.content ?? []) {
      if (block.toolUse && block.toolUse.name === request.tool.name) {
        return { ok: true, input: block.toolUse.input };
      }
    }
    return { ok: false, reason: "no-tool-call" };
  }

  async complete(request: TextRequest): Promise<string> {
    const input: ConverseCommandInput = {
      modelId: this.modelId,
      system: [{ text: request.system }],
      messages: toBedrockMessages(request.messages),
      inferenceConfig: { maxTokens: request.maxTokens ?? DEFAULT_TEXT_MAX_TOKENS },
    };

    let output: ConverseCommandOutput;
    try {
      output = await this.client.send(new ConverseCommand(input));
    } catch {
      throw new ProviderError("Bedrock request failed");
    }

    const text = (output.output?.message?.content ?? [])
      .map((block) => block.text ?? "")
      .join("")
      .trim();
    if (text === "") throw new ProviderError("Bedrock returned no text");
    return text;
  }
}

function toBedrockMessages(messages: ChatMessage[]): NonNullable<ConverseCommandInput["messages"]> {
  return messages.map((m) => ({ role: m.role, content: [{ text: m.content }] }));
}
