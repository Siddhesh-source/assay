import base from "./playwright.config";

// `pnpm screenshots`: one walk through the product on made-up data, saved to /screenshots for the
// README. Not a test, so it isn't part of `pnpm e2e` or CI.
const config = { ...base, testDir: "./e2e/tour", testMatch: "*.tour.ts", retries: 0, timeout: 300_000 };

export default config;
