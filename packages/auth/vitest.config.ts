import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    testTimeout: 30_000,
    // Testcontainers may pull postgres:18-alpine on first run.
    hookTimeout: 180_000,
  },
});
