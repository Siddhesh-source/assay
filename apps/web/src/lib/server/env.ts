import { z } from "zod";

const optional = z.string().trim().min(1).optional();

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    DATABASE_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters."),
    BETTER_AUTH_URL: z.url(),
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    GITHUB_CLIENT_ID: optional,
    GITHUB_CLIENT_SECRET: optional,
    EMAIL_TRANSPORT: z.enum(["outbox", "resend", "smtp"]).default("outbox"),
    EMAIL_OUTBOX_DIR: z.string().default(".outbox"),
    RESEND_API_KEY: optional,
    /** 465 is encrypted from the start; any other port must upgrade with STARTTLS. */
    SMTP_HOST: optional,
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
    SMTP_USER: optional,
    SMTP_PASSWORD: optional,
    EMAIL_FROM: optional,
    /** Lets the Playwright run use the file outbox against a production build. */
    ASSAY_E2E: z.enum(["0", "1"]).default("0"),
    /** Our worker role: the only principal the customer's AssayReadOnly role trusts. */
    ASSAY_AWS_PRINCIPAL_ARN: z.string().regex(/^arn:aws:iam::\d{12}:role\/[\w+=,.@/-]+$/).optional(),
    /** S3 URL of infra/customer/aws-role.yaml; CloudFormation quick-create only accepts S3. */
    ASSAY_AWS_TEMPLATE_URL: z.url().optional(),
    ASSAY_AWS_REGION: z.string().regex(/^[a-z]{2}(-[a-z]+)+-\d$/).default("us-east-1"),
    /** Assay staff allowed on /ops, comma-separated. Unset: nobody. Set outside the repo. */
    ASSAY_OPS_EMAILS: z
      .string()
      .default("")
      .transform((s) => s.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean)),
    /** Our GitHub App (infra/github-app/manifest.json). All optional; the GitHub card says when unset. */
    GITHUB_APP_SLUG: z.string().regex(/^[a-z0-9-]+$/).optional(),
    GITHUB_APP_CLIENT_ID: optional,
    GITHUB_APP_CLIENT_SECRET: optional,
    GITHUB_APP_WEBHOOK_SECRET: z.string().min(20, "GITHUB_APP_WEBHOOK_SECRET must be at least 20 characters.").optional(),
    /** Google Workspace connector: its own OAuth client, separate from Google sign-in. */
    ASSAY_GOOGLE_WORKSPACE_CLIENT_ID: optional,
    ASSAY_GOOGLE_WORKSPACE_CLIENT_SECRET: optional,
    /** KMS key that seals customer tokens (decision 0007). */
    ASSAY_KMS_KEY_ID: optional,
    ASSAY_KMS_REGION: z.string().regex(/^[a-z]{2}(-[a-z]+)+-\d$/).default("ap-south-1"),
    /** The evidence store, read-only here: the drawer shows a finding's observed values from it. */
    ASSAY_S3_BUCKET: optional,
    /** A local folder as the evidence store: development and the e2e run only. */
    ASSAY_EVIDENCE_DIR: optional,
    ASSAY_S3_ENDPOINT: optional.pipe(z.url().optional()),
    ASSAY_S3_REGION: z.string().default("auto"),
    ASSAY_S3_ACCESS_KEY_ID: optional,
    ASSAY_S3_SECRET_ACCESS_KEY: optional,
    /** e2e only: a fake STS (account 999999999999 refuses, any other account accepts). */
    ASSAY_AWS_FAKE: z.enum(["0", "1"]).default("0"),
  })
  .superRefine((env, ctx) => {
    if (env.EMAIL_TRANSPORT === "resend" && (!env.RESEND_API_KEY || !env.EMAIL_FROM)) {
      ctx.addIssue({ code: "custom", message: "EMAIL_TRANSPORT=resend needs RESEND_API_KEY and EMAIL_FROM." });
    }
    if (env.EMAIL_TRANSPORT === "smtp" && !(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASSWORD && env.EMAIL_FROM)) {
      ctx.addIssue({ code: "custom", message: "EMAIL_TRANSPORT=smtp needs SMTP_HOST, SMTP_USER, SMTP_PASSWORD and EMAIL_FROM." });
    }
    if (env.NODE_ENV === "production" && env.EMAIL_TRANSPORT === "outbox" && env.ASSAY_E2E !== "1") {
      ctx.addIssue({ code: "custom", message: "The file outbox is for development and tests; set EMAIL_TRANSPORT to resend or smtp." });
    }
    if (env.ASSAY_EVIDENCE_DIR && env.NODE_ENV === "production" && env.ASSAY_E2E !== "1") {
      ctx.addIssue({ code: "custom", message: "ASSAY_EVIDENCE_DIR is for development and tests; set ASSAY_S3_BUCKET." });
    }
    if (env.ASSAY_AWS_FAKE === "1" && env.ASSAY_E2E !== "1") {
      ctx.addIssue({ code: "custom", message: "ASSAY_AWS_FAKE is for the e2e run only (needs ASSAY_E2E=1)." });
    }
    const app = [env.GITHUB_APP_SLUG, env.GITHUB_APP_CLIENT_ID, env.GITHUB_APP_CLIENT_SECRET];
    if (app.some(Boolean) && !app.every(Boolean)) {
      ctx.addIssue({ code: "custom", message: "Set GITHUB_APP_SLUG, GITHUB_APP_CLIENT_ID and GITHUB_APP_CLIENT_SECRET together, or none." });
    }
    if (Boolean(env.ASSAY_S3_ACCESS_KEY_ID) !== Boolean(env.ASSAY_S3_SECRET_ACCESS_KEY)) {
      ctx.addIssue({ code: "custom", message: "Set both ASSAY_S3_ACCESS_KEY_ID and ASSAY_S3_SECRET_ACCESS_KEY, or neither." });
    }
    if (Boolean(env.ASSAY_GOOGLE_WORKSPACE_CLIENT_ID) !== Boolean(env.ASSAY_GOOGLE_WORKSPACE_CLIENT_SECRET)) {
      ctx.addIssue({ code: "custom", message: "Set both ASSAY_GOOGLE_WORKSPACE_CLIENT_ID and ASSAY_GOOGLE_WORKSPACE_CLIENT_SECRET, or neither." });
    }
    if (env.ASSAY_GOOGLE_WORKSPACE_CLIENT_ID && !env.ASSAY_KMS_KEY_ID && env.ASSAY_E2E !== "1") {
      ctx.addIssue({ code: "custom", message: "Google Workspace needs ASSAY_KMS_KEY_ID to seal its refresh tokens." });
    }
    for (const p of ["GOOGLE", "GITHUB"] as const) {
      if (Boolean(env[`${p}_CLIENT_ID`]) !== Boolean(env[`${p}_CLIENT_SECRET`])) {
        ctx.addIssue({ code: "custom", message: `Set both ${p}_CLIENT_ID and ${p}_CLIENT_SECRET, or neither.` });
      }
    }
  });

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Parsed lazily so builds and unit tests do not need secrets. */
export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}

export function parseEnv(source: Record<string, string | undefined>): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid environment:\n${parsed.error.issues.map((i) => `- ${i.path.join(".") || "env"}: ${i.message}`).join("\n")}`);
  }
  return parsed.data;
}

export function oauthCredentials(provider: "GOOGLE" | "GITHUB") {
  const e = env();
  const clientId = e[`${provider}_CLIENT_ID`];
  const clientSecret = e[`${provider}_CLIENT_SECRET`];
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}
