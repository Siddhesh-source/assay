import { documents, findings, questionnaireAnswers, withTenant } from "@assay/db";
import { count, desc, eq, inArray } from "drizzle-orm";

export type Waiting = {
  /** Findings open or with a proposed fix. */
  findings: number;
  /** Policies whose latest version is a draft to review. */
  policies: number;
  /** Questionnaire answers nobody has settled. */
  answers: number;
};

/** How much needs a person, by screen: the navigation's counts and the overview's queue. */
export async function getWaiting(orgId: string): Promise<Waiting> {
  return withTenant(orgId, async (tx) => {
    const [open] = await tx.select({ n: count() }).from(findings).where(inArray(findings.status, ["open", "fix_proposed"]));
    const latest = await tx
      .selectDistinctOn([documents.policyKey], { status: documents.status })
      .from(documents)
      .where(eq(documents.kind, "policy"))
      .orderBy(documents.policyKey, desc(documents.version));
    const [answers] = await tx.select({ n: count() }).from(questionnaireAnswers).where(eq(questionnaireAnswers.status, "needs_review"));
    return { findings: open?.n ?? 0, policies: latest.filter((d) => d.status === "draft").length, answers: answers?.n ?? 0 };
  });
}
