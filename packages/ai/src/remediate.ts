import { z } from "zod";
import type { AgentSpec } from "./generate";
import { loadPrompt, renderTemplate } from "./prompt-file";
import { RemediationProposal } from "./remediation";

export { RemediationProposal };

export const MAX_REPO_FILES = 5;

export const RemediateInput = z.object({
  test: z.object({ id: z.string().min(1), title: z.string().min(1) }),
  result: z.object({ observed: z.record(z.string(), z.unknown()) }),
  template: z.string().min(1).max(10_000),
  files: z.array(z.object({ path: z.string().min(1).max(300), content: z.string().max(100_000) })).max(MAX_REPO_FILES),
});
export type RemediateInput = z.infer<typeof RemediateInput>;

/** Code guardrails run on the model's answer; any problem goes back to it as the repair message. */
export type RemediationCheck = (input: RemediateInput, out: RemediationProposal) => string[] | Promise<string[]>;

/** A file can't close its own tag and pose as the next instruction. `before` texts then can't match it. */
const fenced = (content: string) => content.replace(/<\/file/gi, "<\\/file");

const prompt = loadPrompt("remediate");

/**
 * Agent 2 (docs/tdd.md): places a reviewed template in the customer's Terraform. The caller passes
 * the guardrails (exact match, paths, size, IAM diff, terraform fmt) as `check`, so a failure gets
 * one repair round inside generate().
 */
export function remediateAgent(check?: RemediationCheck): AgentSpec<RemediateInput, RemediationProposal> {
  return {
    id: prompt.agent,
    promptVersion: prompt.version,
    tier: "careful",
    temperature: 0,
    // Room for a reasoning model's hidden tokens and a few edited blocks.
    maxTokens: 8000,
    input: RemediateInput,
    output: RemediationProposal,
    render: (input) => ({ system: prompt.system, user: renderTemplate(prompt.user, { ...input, files: input.files.map((f) => ({ path: f.path, content: fenced(f.content) })) }) }),
    check: async (input, out) => (out.status === "ok" && check ? check(input, out) : []),
  };
}
