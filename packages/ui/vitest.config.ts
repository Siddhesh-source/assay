import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    // The first render in a file loads jsdom and React, which can take over 5 s on a busy CI runner.
    testTimeout: 20_000,
  },
});
