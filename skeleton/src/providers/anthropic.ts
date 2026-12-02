import Anthropic from "@anthropic-ai/sdk";
import { ProviderError } from "./types.js";
import type { ChatMessage, ModelProvider, TextRequest, ToolRequest, ToolResult } from "./types.js";

export const DEFAULT_ANTHROPIC_MODEL = "claude-opus-5-5";
export const DEFAULT_ANTHROPIC_EFFORT = "low";
export const DEFAULT_ANTHROPIC_MAX_TOKENS = 16000;
/** Asks the API to retry a policy decline on a substitute model, server side. */
export const SERVER_SIDE_FALLBACK_BETA = "server-side-fallback-2026-07-01";

export type AnthropicEffort = "low" | "medium" | "high";

type CreateParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
type Reply = Anthropic.Beta.BetaMessage;

/** The one method of the SDK client that this provider uses. Lets tests pass a stub. */
export interface AnthropicSender {
  beta: {
    messages: {
      create(params: CreateParams): PromiseLike<Reply>;
    };
  };
}

export interface AnthropicProviderOptions {
  /** Replace the SDK client. Without it, one is built from `ANTHROPIC_API_KEY` in `env`. */
  client?: AnthropicSender;
  /** Default: `ANTHROPIC_MODEL` from `env`, else `claude-opus-5-5`. */
  model?: string;
  /** Default: `ANTHROPIC_EFFORT` from `env` (low, medium or high), else `low`. */
  effort?: AnthropicEffort;
  /** Where to read the settings above. Default `process.env`. */
  env?: Readonly<Record<string, string | undefined>>;
}

const present = (value: string | undefined): value is string => value !== undefined && value.trim() !== "";

function parseEffort(value: string | undefined): AnthropicEffort {
  const effort = value?.trim().toLowerCase();
  return effort === "low" || effort === "medium" || effort === "high" ? effort : DEFAULT_ANTHROPIC_EFFORT;
}

/**
 * Strict tool use needs every object schema to set `additionalProperties: false`. Walks
 * properties, items, prefixItems, anyOf/oneOf/allOf and $defs. Exported for tests.
 */
export function isStrictCompatible(schema: unknown): boolean {
  if (schema === null || typeof schema !== "object") return true;
  if (Array.isArray(schema)) return schema.every(isStrictCompatible);
  const node = schema as Record<string, unknown>;
  const props = node["properties"];
  const isObject = node["type"] === "object" || (props !== undefined && typeof props === "object");
  if (isObject) {
    if (node["additionalProperties"] !== false) return false;
  }
  for (const key of ["properties", "$defs", "definitions"]) {
    const child = node[key];
    if (child && typeof child === "object" && !Object.values(child as object).every(isStrictCompatible)) return false;
  }
  for (const key of ["items", "prefixItems", "anyOf", "oneOf", "allOf", "not", "additionalProperties"]) {
    if (key in node && !isStrictCompatible(node[key])) return false;
  }
  return true;
}

/** Turn a typed SDK error into a fixed label. The error text can echo the request, so it is dropped. */
function describeError(error: unknown): { detail: string; message: string } {
  if (error instanceof Anthropic.AuthenticationError) {
    return { detail: "authentication", message: "Anthropic rejected the API key" };
  }
  if (error instanceof Anthropic.RateLimitError) {
    return { detail: "rate-limit", message: "Anthropic rate limit reached" };
  }
  if (error instanceof Anthropic.BadRequestError) {
    // A 400 names the parameter at fault, never the prompt; keep a short slice for diagnosis.
    const why = String(error.message ?? "").slice(0, 200);
    return { detail: "bad-request", message: `Anthropic rejected the request: ${why}` };
  }
  // Before APIError: connection errors are APIError subclasses.
  if (error instanceof Anthropic.APIConnectionError) {
    return { detail: "connection", message: "Anthropic could not be reached" };
  }
  if (error instanceof Anthropic.APIError) {
    return { detail: "api-error", message: `Anthropic API error (status ${error.status ?? "unknown"})` };
  }
  return { detail: "unexpected", message: "Anthropic request failed" };
}

/**
 * Read stop_reason before any content. A refusal names the policy category and never the text.
 * Running out of tokens is only a problem for a tool call, where the input may be cut short.
 */
function stopProblem(reply: Reply, forTool: boolean): { detail: string; message: string } | undefined {
  switch (reply.stop_reason) {
    case "refusal": {
      const category = reply.stop_details?.category ?? "unspecified";
      return { detail: `refusal:${category}`, message: `Anthropic declined the request (category: ${category})` };
    }
    case "model_context_window_exceeded":
      return { detail: "context-window", message: "Anthropic stopped: the context window was exceeded" };
    case "max_tokens":
      return forTool ? { detail: "max-tokens", message: "Anthropic stopped: the token limit was reached" } : undefined;
    default:
      return undefined;
  }
}

/**
 * After a server-side fallback the content holds a `fallback` block, then the substitute model's
 * output. Only that output counts, so blocks from before the last such block are dropped.
 */
function finalBlocks(content: Reply["content"]): Reply["content"] {
  let start = 0;
  content.forEach((block, i) => {
    if (block.type === "fallback") start = i + 1;
  });
  return content.slice(start);
}

const toolOnlyInstruction = (toolName: string): string =>
  `Answer only by calling the tool "${toolName}". Do not write any text outside the tool call.`;

/**
 * Claude through the Anthropic API (Messages API, beta namespace for server-side fallback).
 * The key comes from `ANTHROPIC_API_KEY`. No sampling parameters and no thinking parameter are
 * ever sent: the default model rejects them. Tool use is `auto` with a strict tool and an
 * instruction to answer by calling it, since the default model rejects a forced tool choice.
 */
export class AnthropicProvider implements ModelProvider {
  readonly model: string;
  readonly effort: AnthropicEffort;
  private readonly client: AnthropicSender;

  constructor(options: AnthropicProviderOptions = {}) {
    const env = options.env ?? process.env;
    const model = options.model ?? env["ANTHROPIC_MODEL"];
    this.model = present(model) ? model.trim() : DEFAULT_ANTHROPIC_MODEL;
    this.effort = options.effort ?? parseEffort(env["ANTHROPIC_EFFORT"]);
    if (options.client !== undefined) {
      this.client = options.client;
    } else {
      const apiKey = env["ANTHROPIC_API_KEY"];
      this.client = new Anthropic(present(apiKey) ? { apiKey: apiKey.trim() } : undefined);
    }
  }

  async callTool(request: ToolRequest): Promise<ToolResult> {
    // request.temperature is ignored on purpose: sampling parameters are rejected with a 400.
    const tool: Anthropic.Beta.BetaTool = {
      name: request.tool.name,
      description: request.tool.description,
      input_schema: { ...request.tool.inputSchema, type: "object" },
      // Strict mode only for schemas that meet its rules; others go without it (the code checks the input anyway).
      ...(isStrictCompatible(request.tool.inputSchema) ? { strict: true } : {}),
    };
    const params: CreateParams = {
      ...this.baseParams(
        `${request.system}\n\n${toolOnlyInstruction(request.tool.name)}`,
        request.messages,
        request.maxTokens,
      ),
      tools: [tool],
      tool_choice: { type: "auto" },
    };

    let reply: Reply;
    try {
      reply = await this.client.beta.messages.create(params);
    } catch (error) {
      const described = describeError(error);
      // Fixed labels or the API's parameter error only; never prompt or answer text.
      console.error("anthropic callTool failed:", described.message);
      return { ok: false, reason: "provider-error", detail: described.detail };
    }

    const problem = stopProblem(reply, true);
    if (problem !== undefined) return { ok: false, reason: "provider-error", detail: problem.detail };

    for (const block of finalBlocks(reply.content)) {
      if (block.type === "tool_use" && block.name === request.tool.name) {
        // The SDK parsed the input already. It is an object, not text, and it is not trusted yet.
        return { ok: true, input: block.input };
      }
    }
    return { ok: false, reason: "no-tool-call" };
  }

  async complete(request: TextRequest): Promise<string> {
    const params = this.baseParams(request.system, request.messages, request.maxTokens);

    let reply: Reply;
    try {
      reply = await this.client.beta.messages.create(params);
    } catch (error) {
      throw new ProviderError(describeError(error).message);
    }

    const problem = stopProblem(reply, false);
    if (problem !== undefined) throw new ProviderError(problem.message);

    const text = finalBlocks(reply.content)
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("")
      .trim();
    if (text === "") throw new ProviderError("Anthropic returned no text");
    return text;
  }

  /** What both calls share. Never holds temperature, top_p, top_k or thinking. */
  private baseParams(system: string, messages: ChatMessage[], maxTokens: number | undefined): CreateParams {
    return {
      model: this.model,
      max_tokens: maxTokens ?? DEFAULT_ANTHROPIC_MAX_TOKENS,
      system,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      output_config: { effort: this.effort },
      betas: [SERVER_SIDE_FALLBACK_BETA],
      fallbacks: "default",
    };
  }
}
