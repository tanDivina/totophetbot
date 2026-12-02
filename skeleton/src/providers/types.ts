/**
 * The only way the skeleton talks to a model (design section 4).
 * Free text from a model is only ever a message to the person. Anything that
 * changes state arrives through `callTool` and is validated by the caller.
 */
export interface ModelProvider {
  /**
   * One model turn. The provider makes the model answer by calling the single tool in `tool`
   * (a forced tool choice where the model allows it, an instruction otherwise) and returns its
   * JSON input. The input is not yet trusted.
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
  /** Defaults to 0 for extraction. Providers whose model rejects sampling parameters ignore it. */
  temperature?: number;
}

export type ToolResult =
  | { ok: true; input: unknown }
  | {
      ok: false;
      reason: "no-tool-call" | "provider-error";
      /**
       * Optional short code that says why, such as "rate-limit" or "refusal:cyber". It is a fixed
       * label from the provider, never request or response text.
       */
      detail?: string;
    };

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
