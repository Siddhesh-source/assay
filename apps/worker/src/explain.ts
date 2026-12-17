import { AgentOutputError, dbRunLogger, explainAgent, generate, SecretInPromptError, type ModelProvider, type Tier } from "@assay/ai";
import { AWS_TESTS, GITHUB_TESTS, GOOGLE_TESTS } from "@assay/controls";
import { evidence, findings, notifyEvent, withTenant } from "@assay/db";
import type { ObjectStorage } from "@assay/ledger";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { log } from "./log";

export type ExplainDeps = { storage: ObjectStorage; models: ((tier: Tier) => ModelProvider) | null; now?: () => Date };
export type ExplainResult = { explained: true } | { skipped: string };

const TESTS = [...AWS_TESTS, ...GITHUB_TESTS, ...GOOGLE_TESTS];
/** The part of an evidence payload this job reads (test-run.ts writes it). */
const EvidencePayload = z.object({ test: z.string(), results: z.array(z.object({ resourceRef: z.string(), observed: z.record(z.string(), z.unknown()) })) });

/**
 * agent.explain: explain one newly opened finding from the observed values in its evidence, and
 * store the explanation on it. Models explain; they never change a finding's status.
 */
export async function explainFinding(deps: ExplainDeps, job: { orgId: string; findingId: string }): Promise<ExplainResult> {
  if (!deps.models) return { skipped: "no model configured" };
  const models = deps.models;

  const loaded = await withTenant(job.orgId, async (tx) => {
    const [finding] = await tx.select().from(findings).where(eq(findings.id, job.findingId));
    if (!finding) return null;
    const [record] = await tx.select({ payloadKey: evidence.payloadKey }).from(evidence).where(eq(evidence.testRunId, finding.lastSeenRun));
    return { finding, payloadKey: record?.payloadKey ?? null };
  });
  if (!loaded) return { skipped: "finding not found" };
  const { finding, payloadKey } = loaded;
  if (finding.status === "resolved") return { skipped: "finding resolved" };
  if (finding.explanation) return { skipped: "already explained" };

  const test = TESTS.find((t) => t.id === finding.testId);
  if (!test) throw new Error(`No control test ${finding.testId} in the registry.`);
  if (!payloadKey) throw new Error(`No evidence for run ${finding.lastSeenRun}.`);
  const bytes = await deps.storage.get(payloadKey);
  if (!bytes) throw new Error(`Evidence object ${payloadKey} is missing.`);
  const payload = EvidencePayload.parse(JSON.parse(Buffer.from(bytes).toString("utf8")));
  const result = payload.results.find((r) => r.resourceRef === finding.resourceRef);
  if (!result) throw new Error(`Evidence for ${finding.testId} has no result for this finding's resource.`);

  let explanation;
  try {
    explanation = await generate(
      explainAgent,
      { test: { id: test.id, title: test.title, criteria: test.criteria }, result: { resourceRef: result.resourceRef, observed: result.observed } },
      { orgId: job.orgId, providerFor: models, log: dbRunLogger(job.orgId) },
    );
  } catch (error) {
    // Same input, same outcome: retrying these only spends calls. Both are logged and countable.
    if (error instanceof AgentOutputError) {
      log("warn", "explainer gave no valid answer", { ...job, problems: error.problems.length });
      return { skipped: "no valid explanation" };
    }
    if (error instanceof SecretInPromptError) {
      log("error", "explainer refused a prompt holding a secret", { ...job, kind: error.kind });
      return { skipped: "secret in observed data" };
    }
    throw error; // ProviderError and the rest: the queue retries with backoff.
  }

  await withTenant(job.orgId, async (tx) => {
    await tx
      .update(findings)
      .set({ explanation, explainedAt: deps.now?.() ?? new Date() })
      .where(and(eq(findings.id, finding.id), isNull(findings.explanation)));
    await notifyEvent(tx, { orgId: job.orgId, type: "finding.changed", ids: [finding.id] });
  });
  return { explained: true };
}
