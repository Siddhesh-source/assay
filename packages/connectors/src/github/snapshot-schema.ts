import { z } from "zod";

const isoDate = z.iso.datetime({ offset: true });

export const GitHubRepo = z.object({
  fullName: z.string(),
  archived: z.boolean(),
  private: z.boolean(),
  defaultBranch: z.string(),
  /** Classic branch protection on the default branch; null when the branch isn't protected. */
  protection: z.object({ requiredApprovals: z.number().int().min(0), allowsForcePushes: z.boolean() }).nullable(),
  /** Active rulesets that apply to the default branch, from any level. */
  rules: z.object({ requiredApprovals: z.number().int().min(0).nullable(), blocksForcePushes: z.boolean() }),
  /** null: GitHub didn't let us read it (see `unreadable`). */
  dependabotAlerts: z.boolean().nullable(),
  openCriticalAlerts: z.array(z.object({ number: z.number().int(), createdAt: isoDate })).nullable(),
  secretScanning: z.enum(["enabled", "disabled"]).nullable(),
  mergedPulls: z.object({
    since: isoDate,
    truncated: z.boolean(),
    items: z.array(z.object({ number: z.number().int(), author: z.string(), mergedAt: isoDate, approvedBy: z.array(z.string()) })),
  }),
});
export type GitHubRepo = z.infer<typeof GitHubRepo>;

export const GitHubSnapshot = z.object({
  version: z.literal(1),
  takenAt: isoDate,
  account: z.object({ login: z.string(), type: z.enum(["Organization", "User"]) }),
  /** Organization accounts only. Each part is null when GitHub refused it. */
  org: z.object({ twoFactorRequired: z.boolean().nullable(), membersWithout2fa: z.array(z.string()).nullable() }).nullable(),
  repos: z.array(GitHubRepo),
  unreadable: z.array(z.object({ scope: z.string(), status: z.number().int() })),
});
export type GitHubSnapshot = z.infer<typeof GitHubSnapshot>;
