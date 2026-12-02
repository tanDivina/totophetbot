import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

// Browser stand-in for `node:crypto`. The skeleton hashes the approval summary with it, and the
// browser has no such module. Used for the client bundle only; the server uses Node's own.
const SHA256_SHIM = path.join(here, "src/web/sha256-shim.ts");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The skeleton and this app's own src/ are TypeScript source, so Next compiles them.
  transpilePackages: ["@totophetbot/skeleton"],
  // The skeleton lives in the repo root workspace, one level above the app (matters on Vercel).
  outputFileTracingRoot: path.join(here, "../.."),
  // Type checking runs in `next build`. Lint is not configured for this app.
  eslint: { ignoreDuringBuilds: true },
  webpack(config, { isServer, webpack }) {
    // Source files import their siblings as "./x.js", as NodeNext requires. Map that to x.ts / x.tsx.
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      ".js": [".ts", ".tsx", ".js"],
      ".mjs": [".mts", ".mjs"],
    };

    if (!isServer) {
      config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^node:crypto$/, SHA256_SHIM));
      // The skeleton index also exports the Bedrock and Anthropic providers. Nothing in the
      // browser calls them, so keep both SDKs out of the client bundle. An alias of `false`
      // also covers every subpath, so `@aws-sdk` stands for all `@aws-sdk/*` packages. The
      // server bundle keeps them: the model routes need them.
      config.resolve.alias = {
        ...config.resolve.alias,
        "@aws-sdk": false,
        "@aws-sdk/client-bedrock-runtime": false,
        "@anthropic-ai/sdk": false,
      };
    }
    return config;
  },
};

export default nextConfig;
