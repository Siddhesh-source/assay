import { z } from "zod";

const optional = z.string().trim().transform((v) => v || undefined).optional();

const Env = z
  .object({
    DATABASE_URL: z.url(),
    ASSAY_AWS_REGION: z.string().default("us-east-1"),
    ASSAY_S3_BUCKET: z.string().min(3),
    ASSAY_S3_ENDPOINT: optional.pipe(z.url().optional()),
    ASSAY_S3_REGION: z.string().default("auto"),
    ASSAY_S3_ACCESS_KEY_ID: optional,
    ASSAY_S3_SECRET_ACCESS_KEY: optional,
    /** Where people open Assay, for the links in Slack alerts. */
    ASSAY_APP_URL: optional.pipe(z.url().optional()),
    /** The GitHub App (docs/setup/github-app.md). Env files can't hold newlines, so \n escapes are expanded. */
    GITHUB_APP_ID: optional.pipe(z.string().regex(/^\d+$/, "GITHUB_APP_ID is the numeric app ID.").optional()),
    GITHUB_APP_PRIVATE_KEY: optional.transform((v) => v?.replaceAll("\\n", "\n")),
    /** Google Workspace connector and the KMS key that seals its tokens (decision 0007). */
    ASSAY_GOOGLE_WORKSPACE_CLIENT_ID: optional,
    ASSAY_GOOGLE_WORKSPACE_CLIENT_SECRET: optional,
    ASSAY_KMS_KEY_ID: optional,
    ASSAY_KMS_REGION: z.string().default("ap-south-1"),
  })
  .refine((e) => Boolean(e.ASSAY_S3_ACCESS_KEY_ID) === Boolean(e.ASSAY_S3_SECRET_ACCESS_KEY), {
    message: "Set both ASSAY_S3_ACCESS_KEY_ID and ASSAY_S3_SECRET_ACCESS_KEY, or neither.",
  })
  .refine((e) => Boolean(e.GITHUB_APP_ID) === Boolean(e.GITHUB_APP_PRIVATE_KEY), {
    message: "Set both GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY, or neither.",
  })
  .refine((e) => Boolean(e.ASSAY_GOOGLE_WORKSPACE_CLIENT_ID) === Boolean(e.ASSAY_GOOGLE_WORKSPACE_CLIENT_SECRET), {
    message: "Set both ASSAY_GOOGLE_WORKSPACE_CLIENT_ID and ASSAY_GOOGLE_WORKSPACE_CLIENT_SECRET, or neither.",
  })
  .refine((e) => !e.ASSAY_GOOGLE_WORKSPACE_CLIENT_ID || Boolean(e.ASSAY_KMS_KEY_ID), {
    message: "Google Workspace needs ASSAY_KMS_KEY_ID to open its sealed tokens.",
  });
export type WorkerEnv = z.infer<typeof Env>;

export const parseEnv = (source: Record<string, string | undefined>): WorkerEnv => Env.parse(source);
