import { describe, expect, it } from "vitest";
import rawConfig from "../next.config.mjs";

// The config is a plain .mjs file. Its types come from JSDoc and say `webpack` may be missing, so
// the test reads it through the small shape it actually has.
interface FakeConfig {
  resolve: { alias?: Record<string, unknown>; extensionAlias?: Record<string, string[]> };
  plugins: unknown[];
}

interface AppConfig {
  transpilePackages: string[];
  outputFileTracingRoot: string;
  webpack(config: FakeConfig, options: { isServer: boolean; webpack: unknown }): FakeConfig;
}

const nextConfig = rawConfig as unknown as AppConfig;

class FakeReplacementPlugin {
  constructor(
    readonly pattern: RegExp,
    readonly replacement: string,
  ) {}
}

function runWebpack(isServer: boolean): FakeConfig {
  const config: FakeConfig = { resolve: {}, plugins: [] };
  const webpack = { NormalModuleReplacementPlugin: FakeReplacementPlugin };
  nextConfig.webpack(config, { isServer, webpack });
  return config;
}

describe("next.config.mjs", () => {
  it("compiles the skeleton package, which ships TypeScript source", () => {
    expect(nextConfig.transpilePackages).toContain("@totophetbot/skeleton");
  });

  it("traces files from the repository root, which is above the app folder", () => {
    expect(nextConfig.outputFileTracingRoot.replace(/\\/g, "/")).not.toMatch(/apps\/abuela\/?$/);
  });

  it("maps './x.js' imports to TypeScript files for both server and client", () => {
    for (const isServer of [true, false]) {
      const alias = runWebpack(isServer).resolve.extensionAlias;
      expect(alias?.[".js"]).toEqual([".ts", ".tsx", ".js"]);
    }
  });

  it("swaps node:crypto for the browser SHA-256 shim in the client bundle only", () => {
    const client = runWebpack(false);
    const plugin = client.plugins[0] as FakeReplacementPlugin;
    expect(plugin).toBeInstanceOf(FakeReplacementPlugin);
    expect(plugin.pattern.test("node:crypto")).toBe(true);
    expect(plugin.pattern.test("node:crypto/extra")).toBe(false);
    expect(plugin.replacement).toMatch(/src[\\/]web[\\/]sha256-shim\.ts$/);

    expect(runWebpack(true).plugins).toEqual([]);
  });

  it("keeps the AWS and Anthropic SDKs out of the client bundle and leaves them in the server one", () => {
    const client = runWebpack(false).resolve.alias;
    expect(client?.["@aws-sdk/client-bedrock-runtime"]).toBe(false);
    expect(client?.["@anthropic-ai/sdk"]).toBe(false);

    const server = runWebpack(true).resolve.alias;
    expect(server?.["@aws-sdk/client-bedrock-runtime"]).toBeUndefined();
    expect(server?.["@anthropic-ai/sdk"]).toBeUndefined();
  });
});
