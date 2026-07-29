import { defineConfig } from "vitest/config";

/**
 * The domain suite runs in plain Node with no Vite plugins.
 *
 * `src/cube` imports nothing from React, the DOM or Cloudflare, so it needs
 * neither the worker environment nor the Redwood transform. Keeping this config
 * separate from `vite.config.mts` is what preserves that: a test that reaches
 * for a binding fails to resolve here instead of quietly acquiring one.
 */
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
  resolve: {
    alias: { "@": new URL("./src", import.meta.url).pathname },
  },
});
