import type { ModelProvider, TextRequest, ToolRequest, ToolResult } from "./types.js";

/**
 * One scripted reply. Entries are consumed in order, one per provider call.
 *
 * - A `callTool` call needs an entry with `toolInput` (returns `{ ok: true }`)
 *   or `fail` (returns `{ ok: false, reason }`).
 * - A `complete` call needs an entry with `text`.
 * - `match`, when present, is checked against the request. If it returns false
 *   the call throws, so a test fails loudly on an unexpected prompt.
 */
export interface FakeScriptEntry {
  match?: (request: ToolRequest | TextRequest) => boolean;
  toolInput?: unknown;
  fail?: "no-tool-call" | "provider-error";
  text?: string;
}

export interface RecordedCall {
  kind: "callTool" | "complete";
  request: ToolRequest | TextRequest;
}

/** Scripted provider for tests. Never opens a socket and never reads credentials. */
export class FakeProvider implements ModelProvider {
  private readonly script: FakeScriptEntry[];
  private position = 0;
  private readonly recorded: RecordedCall[] = [];

  constructor(script: FakeScriptEntry[] = []) {
    this.script = [...script];
  }

  /** Every request received so far, in order. Copies, so later mutation by the caller cannot change them. */
  get calls(): readonly RecordedCall[] {
    return this.recorded;
  }

  /** Number of script entries not yet consumed. */
  get remaining(): number {
    return this.script.length - this.position;
  }

  async callTool(request: ToolRequest): Promise<ToolResult> {
    const entry = this.take("callTool", request);
    if (entry.fail !== undefined) return { ok: false, reason: entry.fail };
    if (!("toolInput" in entry)) {
      throw new Error(`FakeProvider: script entry ${this.position} has no toolInput or fail for a callTool call`);
    }
    return { ok: true, input: entry.toolInput };
  }

  async complete(request: TextRequest): Promise<string> {
    const entry = this.take("complete", request);
    if (typeof entry.text !== "string") {
      throw new Error(`FakeProvider: script entry ${this.position} has no text for a complete call`);
    }
    return entry.text;
  }

  private take(kind: RecordedCall["kind"], request: ToolRequest | TextRequest): FakeScriptEntry {
    this.recorded.push({ kind, request: structuredClone(request) });
    const entry = this.script[this.position];
    if (entry === undefined) {
      throw new Error(`FakeProvider: script ran out at call ${this.recorded.length} (${kind})`);
    }
    this.position += 1;
    if (entry.match !== undefined && !entry.match(request)) {
      throw new Error(`FakeProvider: request ${this.position} (${kind}) did not match its script entry`);
    }
    return entry;
  }
}
