import { defineConfig, devices } from "@playwright/test";
import { ADMIN_DATABASE_URL, APP_DATABASE_URL, BASE_URL, E2E_PORT as PORT, EVIDENCE_DIR, OPS_EMAIL, OUTBOX_DIR } from "./e2e/env";

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  timeout: 60_000,
  use: { baseURL: BASE_URL, trace: "retain-on-failure", ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
  webServer: {
    command: `tsx e2e/prepare-db.ts && next start -H localhost -p ${PORT}`,
    url: `${BASE_URL}/design`,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: "pipe",
    env: {
      NODE_ENV: "production",
      ASSAY_E2E: "1",
      E2E_ADMIN_DATABASE_URL: ADMIN_DATABASE_URL,
      DATABASE_URL: APP_DATABASE_URL,
      BETTER_AUTH_URL: BASE_URL,
      BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? "e2e-only-secret-not-for-production-0123456789",
      EMAIL_TRANSPORT: "outbox",
      EMAIL_OUTBOX_DIR: OUTBOX_DIR,
      ASSAY_EVIDENCE_DIR: EVIDENCE_DIR,
      // Placeholder OAuth apps so the sign-in screen shows its real layout. The e2e never clicks them.
      GOOGLE_CLIENT_ID: "e2e-google",
      GOOGLE_CLIENT_SECRET: "e2e-google",
      GITHUB_CLIENT_ID: "e2e-github",
      GITHUB_CLIENT_SECRET: "e2e-github",
      // Fake STS: account 999999999999 has no stack, any other account verifies (lib/server/aws.ts).
      ASSAY_AWS_FAKE: "1",
      ASSAY_AWS_TEMPLATE_URL: "https://assay-e2e.s3.amazonaws.com/aws-role.yaml",
      ASSAY_AWS_PRINCIPAL_ARN: "arn:aws:iam::000000000000:role/assay-worker",
      ASSAY_OPS_EMAILS: OPS_EMAIL,
      // Placeholder GitHub App: the install link points at it; the e2e never leaves Assay.
      GITHUB_APP_SLUG: "assay-e2e",
      GITHUB_APP_CLIENT_ID: "Iv1.e2e",
      GITHUB_APP_CLIENT_SECRET: "e2e-github-app",
      // Placeholder Workspace client: the connect link points at Google; the e2e never follows it.
      ASSAY_GOOGLE_WORKSPACE_CLIENT_ID: "e2e-workspace.apps.googleusercontent.com",
      ASSAY_GOOGLE_WORKSPACE_CLIENT_SECRET: "e2e-workspace",
    },
  },
});
