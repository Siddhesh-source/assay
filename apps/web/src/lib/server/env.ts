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
    EMAIL_TRANSPORT: z.enum(["outbox", "resend"]).default("outbox"),
    EMAIL_OUTBOX_DIR: z.string().default(".outbox"),
    RESEND_API_KEY: optional,
    EMAIL_FROM: optional,
    /** Lets the Playwright run use the file outbox against a production build. */
    ASSAY_E2E: z.enum(["0", "1"]).default("0"),
  })
  .superRefine((env, ctx) => {
    if (env.EMAIL_TRANSPORT === "resend" && (!env.RESEND_API_KEY || !env.EMAIL_FROM)) {
      ctx.addIssue({ code: "custom", message: "EMAIL_TRANSPORT=resend needs RESEND_API_KEY and EMAIL_FROM." });
    }
    if (env.NODE_ENV === "production" && env.EMAIL_TRANSPORT === "outbox" && env.ASSAY_E2E !== "1") {
      ctx.addIssue({ code: "custom", message: "The file outbox is for development and tests; set EMAIL_TRANSPORT=resend." });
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
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      throw new Error(`Invalid environment:\n${parsed.error.issues.map((i) => `- ${i.path.join(".") || "env"}: ${i.message}`).join("\n")}`);
    }
    cached = parsed.data;
  }
  return cached;
}

export function oauthCredentials(provider: "GOOGLE" | "GITHUB") {
  const e = env();
  const clientId = e[`${provider}_CLIENT_ID`];
  const clientSecret = e[`${provider}_CLIENT_SECRET`];
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}
