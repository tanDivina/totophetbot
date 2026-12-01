/**
 * The only way the skeleton talks to a model (design section 4).
 * Free text from a model is only ever a message to the person. Anything that
 * changes state arrives through `callTool` and is validated by the caller.
 */
export interface ModelProvider {
  /**
   * One model turn. The provider forces the model to call the single tool in
   * `tool` and returns its JSON input. The input is not yet trusted.
   */
  callTool(request: ToolRequest): Promise<ToolResult>;

  /** Free text for the person, such as a warm rewording of a question. Never applied to state. */
  complete(request: TextRequest): Promise<string>;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ToolRequest {
  system: string;
  messages: ChatMessage[];
  tool: { name: string; description: string; inputSchema: object };
  maxTokens?: number;
  /** Defaults to 0 for extraction. */
  temperature?: number;
}

export type ToolResult =
  | { ok: true; input: unknown }
  | { ok: false; reason: "no-tool-call" | "provider-error" };

export interface TextRequest {
  system: string;
  messages: ChatMessage[];
  maxTokens?: number;
}

/**
 * Thrown by `complete` when the model call fails. The message never contains
 * request or response text, since those hold personal data.
 */
export class ProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderError";
  }
}
