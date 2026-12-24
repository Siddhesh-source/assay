import type { SplitDiffRow } from "@assay/ui";

// Made-up data for the landing page, in the shapes the product produces. Test titles come from the real catalogue.

/** The checks that need work in the sample scan. */
export const SAMPLE_FAILING: ReadonlySet<string> = new Set(["AWS-03", "AWS-05", "GH-05"]);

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
  { seq: 41, text: "CloudTrail is on in every region: pass" },
  { seq: 42, text: "Bucket invoices blocks public access: fail" },
  { seq: 43, text: "Everyone on GitHub has 2FA: pass" },
  { seq: 44, text: "Bucket invoices blocks public access: pass" },
  { seq: 45, text: "Database backups kept 7 days: pass" },
];

/** What the first sample record is chained to. */
export const SAMPLE_GENESIS = "assay-sample";
