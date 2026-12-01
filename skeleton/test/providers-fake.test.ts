import { describe, expect, it } from "vitest";
import { FakeProvider } from "../src/providers/index.js";
import type { TextRequest, ToolRequest } from "../src/providers/index.js";

const toolRequest = (content = "hello"): ToolRequest => ({
  system: "sys",
  messages: [{ role: "user", content }],
  tool: { name: "record_extraction", description: "d", inputSchema: { type: "object" } },
});
const textRequest: TextRequest = { system: "sys", messages: [{ role: "user", content: "hi" }] };

describe("FakeProvider (R6.1, R6.2)", () => {
  it("returns scripted tool input and text in order", async () => {
    const fake = new FakeProvider([{ toolInput: { proposals: [] } }, { text: "Hello" }, { toolInput: 2 }]);
    expect(await fake.callTool(toolRequest())).toEqual({ ok: true, input: { proposals: [] } });
    expect(await fake.complete(textRequest)).toBe("Hello");
    expect(await fake.callTool(toolRequest())).toEqual({ ok: true, input: 2 });
    expect(fake.remaining).toBe(0);
  });

  it("returns a scripted failure", async () => {
    const fake = new FakeProvider([{ fail: "no-tool-call" }, { fail: "provider-error" }]);
    expect(await fake.callTool(toolRequest())).toEqual({ ok: false, reason: "no-tool-call" });
    expect(await fake.callTool(toolRequest())).toEqual({ ok: false, reason: "provider-error" });
  });

  it("accepts a null or undefined tool input as a successful call", async () => {
    const fake = new FakeProvider([{ toolInput: null }, { toolInput: undefined }]);
    expect(await fake.callTool(toolRequest())).toEqual({ ok: true, input: null });
    expect(await fake.callTool(toolRequest())).toEqual({ ok: true, input: undefined });
  });

  it("records every request, including ones that fail", async () => {
    const fake = new FakeProvider([{ toolInput: {} }, { text: "x" }]);
    await fake.callTool(toolRequest("one"));
    await fake.complete(textRequest);
    await expect(fake.callTool(toolRequest("three"))).rejects.toThrow();
    expect(fake.calls.map((c) => c.kind)).toEqual(["callTool", "complete", "callTool"]);
    expect((fake.calls[0]!.request as ToolRequest).messages[0]!.content).toBe("one");
    expect((fake.calls[2]!.request as ToolRequest).messages[0]!.content).toBe("three");
  });

  it("stores copies of requests, so later mutation does not change the record", async () => {
    const fake = new FakeProvider([{ toolInput: {} }]);
    const request = toolRequest("original");
    await fake.callTool(request);
    request.messages[0]!.content = "changed";
    expect((fake.calls[0]!.request as ToolRequest).messages[0]!.content).toBe("original");
  });

  it("throws when the script runs out", async () => {
    const empty = new FakeProvider();
    await expect(empty.callTool(toolRequest())).rejects.toThrow(/ran out/);
    await expect(empty.complete(textRequest)).rejects.toThrow(/ran out/);

    const one = new FakeProvider([{ text: "only" }]);
    await one.complete(textRequest);
    await expect(one.complete(textRequest)).rejects.toThrow(/ran out/);
  });

  it("checks match and throws when it returns false", async () => {
    const fake = new FakeProvider([
      { match: (r) => r.messages.some((m) => m.content.includes("tour")), toolInput: "ok" },
      { match: () => false, toolInput: "never" },
    ]);
    expect(await fake.callTool(toolRequest("a tour"))).toEqual({ ok: true, input: "ok" });
    await expect(fake.callTool(toolRequest())).rejects.toThrow(/did not match/);
  });

  it("throws when the entry kind does not fit the call", async () => {
    const fake = new FakeProvider([{ text: "t" }, { toolInput: {} }]);
    await expect(fake.callTool(toolRequest())).rejects.toThrow(/no toolInput/);
    await expect(fake.complete(textRequest)).rejects.toThrow(/no text/);
  });

  it("is not affected by changes to the script array after construction", async () => {
    const script = [{ text: "a" }];
    const fake = new FakeProvider(script);
    script.push({ text: "b" });
    await fake.complete(textRequest);
    await expect(fake.complete(textRequest)).rejects.toThrow(/ran out/);
  });

  it("works without any AWS configuration", async () => {
    const fake = new FakeProvider([{ text: "x" }]);
    await expect(fake.complete(textRequest)).resolves.toBe("x");
  });
});
