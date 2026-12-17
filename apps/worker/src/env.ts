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
    /** The GitHub App (docs/setup/github-app.md). Env files can't hold newlines, so \n escapes are expanded. */
    GITHUB_APP_ID: optional.pipe(z.string().regex(/^\d+$/, "GITHUB_APP_ID is the numeric app ID.").optional()),
    GITHUB_APP_PRIVATE_KEY: optional.transform((v) => v?.replaceAll("\\n", "\n")),
  })
  .refine((e) => Boolean(e.ASSAY_S3_ACCESS_KEY_ID) === Boolean(e.ASSAY_S3_SECRET_ACCESS_KEY), {
    message: "Set both ASSAY_S3_ACCESS_KEY_ID and ASSAY_S3_SECRET_ACCESS_KEY, or neither.",
  })
  .refine((e) => Boolean(e.GITHUB_APP_ID) === Boolean(e.GITHUB_APP_PRIVATE_KEY), {
    message: "Set both GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY, or neither.",
  });
export type WorkerEnv = z.infer<typeof Env>;

export const parseEnv = (source: Record<string, string | undefined>): WorkerEnv => Env.parse(source);
