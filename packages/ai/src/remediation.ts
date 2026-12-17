import { z } from "zod";

/**
 * The remediation agent's output (docs/tdd.md "Agent 2"). Kept apart from the agent so screens can
 * parse a stored proposal without loading the prompt file: import it from "@assay/ai/remediation".
 */
export const RemediationEdit = z.object({ path: z.string().min(1).max(300), before: z.string().max(20_000), after: z.string().max(20_000) });
export type RemediationEdit = z.infer<typeof RemediationEdit>;

export const MAX_PR_TITLE = 72;

/**
 * Models can't count characters: a 75-character title survived a repair round in the eval. Titles
 * are cut in code at the last word that fits, instead of failing the whole answer.
 */
export function shortenTitle(title: string): string {
  const t = title.trim().replace(/\s+/g, " ");
  if (t.length <= MAX_PR_TITLE) return t;
  const cut = t.slice(0, MAX_PR_TITLE + 1);
  const space = cut.lastIndexOf(" ");
  return (space > "fix(security): ".length ? cut.slice(0, space) : t.slice(0, MAX_PR_TITLE)).replace(/[\s,;:&-]+$/, "");
}

export const RemediationProposal = z
  .object({
    status: z.enum(["ok", "needs_human"]),
    reason: z.string().max(1000).default(""),
    edits: z.array(RemediationEdit).max(10).default([]),
    pr_title: z.string().max(200).default("").transform(shortenTitle),
    pr_body: z.string().max(8000).default(""),
    risk: z.enum(["low", "medium", "high"]).default("high"),
  })
  .superRefine((p, ctx) => {
    if (p.status === "needs_human") {
      if (!p.reason.trim()) ctx.addIssue({ code: "custom", path: ["reason"], message: "reason is required when status is needs_human" });
      return;
    }
    if (p.edits.length === 0) ctx.addIssue({ code: "custom", path: ["edits"], message: "status ok needs at least one edit" });
    if (!/^fix\(security\): \S/.test(p.pr_title)) ctx.addIssue({ code: "custom", path: ["pr_title"], message: 'pr_title must start with "fix(security): "' });
    if (!p.pr_body.trim()) ctx.addIssue({ code: "custom", path: ["pr_body"], message: "pr_body is required when status is ok" });
  });
export type RemediationProposal = z.infer<typeof RemediationProposal>;
