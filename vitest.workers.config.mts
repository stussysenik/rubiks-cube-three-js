import { cloudflareTest } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";

/**
 * The log suite runs inside workerd, against a real Durable Object.
 *
 * The claims this project makes about its history — gapless sequence numbers,
 * append-only under reset, constant-cost seek at any depth — are claims about
 * SQLite and about Durable Object semantics. A mock would restate them rather
 * than test them, so these tests run in the same runtime the Worker deploys to,
 * reading the bindings out of `wrangler.jsonc`.
 */
export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      main: "./src/log/test-entry.ts",
    }),
  ],
  test: {
    include: ["src/**/*.worker-test.ts"],
  },
  resolve: {
    alias: { "@": new URL("./src", import.meta.url).pathname },
  },
});
