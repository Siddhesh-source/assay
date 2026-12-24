import type { SplitDiffRow } from "@assay/ui";

// Made-up data for the landing page, in the shapes the product produces. Checks come from the real catalogue.

/** The checks that need work in the sample scan. The first is the one the page follows. */
export const SAMPLE_FAILING = ["AWS-05", "AWS-03", "GH-05"] as const;
export const SAMPLE_RESOURCES: Record<(typeof SAMPLE_FAILING)[number], string> = { "AWS-05": "s3 invoices", "AWS-03": "iam deploy-bot", "GH-05": "northwind/api" };

export const SAMPLE_DIFF: SplitDiffRow[] = [
  { kind: "gap", lines: 13 },
  { kind: "row", left: { no: 14, text: "  block_public_acls       = false", kind: "del" }, right: { no: 14, text: "  block_public_acls       = true", kind: "add" } },
  { kind: "row", left: { no: 15, text: "  block_public_policy     = false", kind: "del" }, right: { no: 15, text: "  block_public_policy     = true", kind: "add" } },
  { kind: "row", left: null, right: { no: 16, text: "  ignore_public_acls      = true", kind: "add" } },
  { kind: "row", left: null, right: { no: 17, text: "  restrict_public_buckets = true", kind: "add" } },
  { kind: "row", left: { no: 16, text: "}", kind: "same" }, right: { no: 18, text: "}", kind: "same" } },
];

export type SampleRecord = { seq: number; text: string };

export const SAMPLE_RECORDS: SampleRecord[] = [
  { seq: 41, text: "CloudTrail is on: pass" },
  { seq: 42, text: "Invoices bucket is private: fail" },
  { seq: 43, text: "GitHub 2FA is on: pass" },
  { seq: 44, text: "Invoices bucket is private: pass" },
  { seq: 45, text: "Backups kept 7 days: pass" },
];

/** What the first sample record is chained to. */
export const SAMPLE_GENESIS = "assay-sample";

export type SampleQuestion = { question: string; /** The answer in a sentence, then the detail. Null when nothing backs one up. */ answer: { short: string; detail: string } | null; sources: string[]; why?: string };

export const SAMPLE_QUESTIONS: SampleQuestion[] = [
  {
    question: "Do all employees use multi-factor authentication?",
    answer: { short: "Yes, everyone.", detail: "Every active Google Workspace account has 2-step verification and every GitHub member has two-factor authentication, both checked on the latest scan." },
    sources: ["GW-01, 2-step verification", "GH-01, GitHub two-factor", "Access Control Policy, version 2"],
  },
  {
    question: "Is code reviewed before it reaches production?",
    answer: { short: "Yes, every change.", detail: "The default branch is protected and needs at least one approving review before a merge." },
    sources: ["GH-02, branch protection", "Change Management Policy, version 1"],
  },
  { question: "When was your last penetration test?", answer: null, sources: [], why: "Nothing in your scans or approved policies mentions one." },
  { question: "Do you hold cyber insurance?", answer: null, sources: [], why: "No source mentions insurance, so this one is for you." },
];
