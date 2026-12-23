import { AgentOutputError, dbRunLogger, policyEvidence, runPolicyPipeline, SecretInPromptError, type ModelProvider, type TestFact, type Tier } from "@assay/ai";
import { policyByKey } from "@assay/ai/policies";
import { AWS_TESTS, GITHUB_TESTS, GOOGLE_TESTS } from "@assay/controls";
import { documents, evidence, integrations, notifyEvent, orgProfiles, orgs, testRuns, withTenant } from "@assay/db";
import type { ObjectStorage } from "@assay/ledger";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { log } from "./log";

export type PolicyDeps = { storage: ObjectStorage | null; models: ((tier: Tier) => ModelProvider) | null };
export type PolicyResult = { drafted: true } | { failed: string } | { skipped: string };

export const TITLES = new Map([...AWS_TESTS, ...GITHUB_TESTS, ...GOOGLE_TESTS].map((t) => [t.id, t.title]));
const Payload = z.object({ results: z.array(z.object({ status: z.string().optional(), observed: z.record(z.string(), z.unknown()).optional() })) });
type Scalar = string | number | boolean;
const isScalar = (v: unknown): v is Scalar => (typeof v === "string" && v.length <= 80) || typeof v === "number" || typeof v === "boolean";

/** Counts and a few settings from a run's stored payload; nothing if the store can't give it. */
export async function readPayload(storage: ObjectStorage | null, key: string | null): Promise<Pick<TestFact, "resources" | "failing" | "observed">> {
  const none = { resources: 0, failing: 0, observed: {} };
  if (!storage || !key) return none;
  try {
    const bytes = await storage.get(key);
    if (!bytes) return none;
    const { results } = Payload.parse(JSON.parse(Buffer.from(bytes).toString("utf8")));
    const first = results[0]?.observed ?? {};
    const observed = Object.fromEntries(Object.entries(first).filter((e): e is [string, Scalar] => isScalar(e[1])));
    return { resources: results.length, failing: results.filter((r) => r.status === "fail").length, observed };
  } catch {
    return none;
  }
}

/** Marks a drafting version failed with a reason the owner can act on. */
export async function failPolicy(job: { orgId: string; documentId: string }, reason: string): Promise<void> {
  await withTenant(job.orgId, async (tx) => {
    await tx.update(documents).set({ status: "failed", error: reason }).where(and(eq(documents.id, job.documentId), eq(documents.status, "drafting")));
    await notifyEvent(tx, { orgId: job.orgId, type: "policy.updated", ids: [job.documentId] });
  });
}

/**
 * agent.policy: draft one policy version from the company's real settings. The agent writes; a
 * person edits and approves. Only a version still `drafting` is filled in.
 */
export async function draftPolicy(deps: PolicyDeps, job: { orgId: string; documentId: string }): Promise<PolicyResult> {
  const loaded = await withTenant(job.orgId, async (tx) => {
    const [doc] = await tx.select().from(documents).where(eq(documents.id, job.documentId));
    if (!doc || doc.status !== "drafting" || !doc.policyKey) return null;
    const [org] = await tx.select({ name: orgs.name }).from(orgs).where(eq(orgs.id, job.orgId));
    const [profile] = await tx.select().from(orgProfiles);
    const active = await tx.select({ id: integrations.id, kind: integrations.kind }).from(integrations).where(eq(integrations.status, "active"));
    const template = policyByKey(doc.policyKey);
    const runs =
      template && template.tests.length && active.length
        ? await tx
            .select({ testId: testRuns.testId, status: testRuns.status, finishedAt: testRuns.finishedAt, evidenceId: evidence.id, seq: evidence.seq, payloadKey: evidence.payloadKey })
            .from(testRuns)
            .leftJoin(evidence, eq(evidence.testRunId, testRuns.id))
            .where(and(inArray(testRuns.testId, template.tests), inArray(testRuns.integrationId, active.map((i) => i.id))))
            .orderBy(desc(testRuns.finishedAt))
        : [];
    return { doc, template, orgName: org?.name ?? "The company", profile, active, runs };
  });
  if (!loaded) return { skipped: "not a drafting policy version" };
  const { doc, template, profile, active, runs } = loaded;
  if (!template) {
    await failPolicy(job, "This policy isn't in the standard set any more.");
    return { failed: "unknown policy" };
  }
  if (!deps.models) {
    await failPolicy(job, "No model is configured on this server, so the agent can't draft. Write this version by hand instead.");
    return { failed: "no model configured" };
  }

  // The latest run of each covered test (runs come newest first).
  const latest = [...new Map([...runs].reverse().map((r) => [r.testId, r])).values()];
  const tests: TestFact[] = await Promise.all(
    latest.map(async (r) => ({
      testId: r.testId,
      title: TITLES.get(r.testId) ?? r.testId,
      status: r.status,
      finishedAt: r.finishedAt.toISOString(),
      evidenceId: r.evidenceId,
      seq: r.seq === null ? null : r.seq.toString(),
      ...(await readPayload(deps.storage, r.payloadKey)),
    })),
  );
  const company = { name: loaded.orgName, headcount: profile?.headcount ?? null, stack: profile?.stack ?? [] };
  const cited = policyEvidence({ template, profile: company, integrations: active.map((i) => i.kind), tests });

  // The pipeline (packages/ai/src/policy-pipeline.ts): draft, verify, judge, repair what failed,
  // and turn anything still unsupported into an owner question. Every model call lands in agent_runs.
  let draft;
  try {
    const result = await runPolicyPipeline(
      { policy: { key: template.key, title: template.title, purpose: template.purpose, criteria: template.criteria, outline: template.outline }, company, evidence: cited },
      { orgId: job.orgId, providerFor: deps.models, log: dbRunLogger(job.orgId) },
    );
    draft = result.draft;
    log("info", "policy drafted", { ...job, ...result.report, firstPass: JSON.stringify(result.report.firstPass) });
  } catch (error) {
    if (error instanceof AgentOutputError) {
      log("warn", "policy agent gave no usable draft", { ...job, problems: error.problems.length });
      await failPolicy(job, `The agent couldn't write a draft with this policy's sections, so nothing was saved. Try drafting again, or write it by hand. First problem: ${error.problems[0] ?? "unknown"}`);
      return { failed: "no valid draft" };
    }
    if (error instanceof SecretInPromptError) {
      log("error", "policy agent refused a prompt holding a secret", { ...job, kind: error.kind });
      await failPolicy(job, "The evidence for this policy looked like it held a secret, so it wasn't sent to the model.");
      return { failed: "secret in evidence" };
    }
    throw error; // Provider trouble: the queue retries once, then worker.ts gives up with a reason.
  }

  await withTenant(job.orgId, async (tx) => {
    await tx
      .update(documents)
      .set({
        status: "draft",
        sections: draft.sections,
        citations: cited,
        openQuestions: draft.open_questions,
        body: draft.sections.map((s) => `## ${s.heading}\n\n${s.body_md}`).join("\n\n"),
        error: null,
      })
      .where(and(eq(documents.id, doc.id), eq(documents.status, "drafting")));
    await notifyEvent(tx, { orgId: job.orgId, type: "policy.updated", ids: [doc.id] });
  });
  return { drafted: true };
}
