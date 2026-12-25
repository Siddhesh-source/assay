import type { PolicySentence } from "@assay/ai";

// A made-up policy draft for the landing page. sample-draft.test.ts runs it through the product's own
// checker, so what code stops here is what code stops in the product. The judge's part is written by hand.

export const SAMPLE_EVIDENCE = [
  { id: "E1", summary: "GH-01 passed: every GitHub member has two-factor authentication on." },
  { id: "E2", summary: "AWS-08 passed: database backups are kept for 7 days." },
  { id: "E3", summary: "AWS-03 failed: 1 of 6 access keys is older than 90 days." },
];

export type SampleStep = { who: "Writer agent" | "Code" | "Judge agent" | "Repair agent"; says: string; stops?: boolean };
export type SampleClaim = {
  sentence: PolicySentence;
  /** What this shows, in a few words. */
  outcome: string;
  tone: "pass" | "warn";
  /** Whether code alone stops the sentence. */
  codeStops: boolean;
  steps: SampleStep[];
  /** What the owner reads in the end. */
  final: string;
};

export const SAMPLE_CLAIMS: SampleClaim[] = [
  {
    sentence: { kind: "fact", text: "Every GitHub member signs in with two-factor authentication.", cites: ["E1"], quote: "every GitHub member has two-factor authentication on", question: undefined, bullet: false },
    outcome: "Kept",
    tone: "pass",
    codeStops: false,
    steps: [
      { who: "Writer agent", says: "Cites the GitHub check and quotes it." },
      { who: "Code", says: "The quote matches the evidence, word for word." },
      { who: "Judge agent", says: "Supported." },
    ],
    final: "Every GitHub member signs in with two-factor authentication.",
  },
  {
    sentence: { kind: "fact", text: "Backups are stored in eu-west-1 and kept for 7 days.", cites: ["E2"], quote: "database backups are kept for 7 days", question: undefined, bullet: false },
    outcome: "Corrected",
    tone: "pass",
    codeStops: true,
    steps: [
      { who: "Writer agent", says: "Cites the backup check." },
      { who: "Code", says: "Stopped. No evidence mentions eu-west-1.", stops: true },
      { who: "Repair agent", says: "Drops the region and keeps what’s true." },
    ],
    final: "Database backups are kept for 7 days.",
  },
  {
    sentence: { kind: "fact", text: "We rotate all of our access keys.", cites: ["E3"], quote: "access keys", question: undefined, bullet: false },
    outcome: "Corrected",
    tone: "pass",
    codeStops: false,
    steps: [
      { who: "Writer agent", says: "Cites the access key check." },
      { who: "Code", says: "The quote is real, so it goes to the judge." },
      { who: "Judge agent", says: "Contradicted. That check failed: one key is too old.", stops: true },
      { who: "Repair agent", says: "Says what the check really found." },
    ],
    final: "One of our 6 access keys is older than 90 days.",
  },
  {
    sentence: { kind: "rule", text: "We tell customers within 24 hours of an incident.", cites: [], quote: undefined, question: undefined, bullet: false },
    outcome: "Handed to you",
    tone: "warn",
    codeStops: true,
    steps: [
      { who: "Writer agent", says: "Has nothing to cite." },
      { who: "Code", says: "Stopped. “Within 24 hours” comes from no evidence.", stops: true },
      { who: "Repair agent", says: "Only you know this, so it becomes a question." },
    ],
    final: "To confirm: how soon do you tell customers about an incident?",
  },
];
