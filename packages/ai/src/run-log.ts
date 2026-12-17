import { agentRuns, newId, withTenant } from "@assay/db";
import type { AgentRunRecord } from "./generate";

/** Writes each model call to agent_runs inside the org's tenant transaction. */
export function dbRunLogger(orgId: string): (record: AgentRunRecord) => Promise<void> {
  return async (r) => {
    await withTenant(orgId, (tx) =>
      tx.insert(agentRuns).values({
        id: newId(),
        orgId,
        agent: r.agent,
        promptVersion: r.promptVersion,
        provider: r.provider,
        model: r.model,
        inputSha256: r.inputSha256,
        output: r.output,
        valid: r.valid,
        tokensIn: r.usage.tokensIn,
        tokensOut: r.usage.tokensOut,
        latencyMs: r.latencyMs,
      }),
    );
  };
}
