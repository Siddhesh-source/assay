import { z } from "zod";

// The standard SOC 2 policy set the policy agent drafts (docs/scope.md: "12 policies").
// Data only: views and the web import this without the model gateway.

export type PolicyTemplate = {
  key: string;
  title: string;
  /** One line on what the policy is for, given to the agent and shown in the list. */
  purpose: string;
  criteria: string[];
  /** The section headings the draft follows, in order. */
  outline: string[];
  /** Control tests whose latest results the draft may cite. */
  tests: string[];
};

export const POLICIES: readonly PolicyTemplate[] = [
  {
    key: "information-security",
    title: "Information Security Policy",
    purpose: "The umbrella policy: who owns security, what the other policies cover, how they are reviewed.",
    criteria: ["CC1.1", "CC2.1", "CC5.3"],
    outline: ["Purpose and scope", "Roles and responsibilities", "Policy set", "Review and exceptions"],
    tests: ["AWS-01", "GH-01", "GW-01"],
  },
  {
    key: "access-control",
    title: "Access Control Policy",
    purpose: "How people get, keep and lose access to systems and data.",
    criteria: ["CC6.1", "CC6.2", "CC6.3"],
    outline: ["Purpose and scope", "Authentication", "Granting and reviewing access", "Privileged access", "Removing access"],
    tests: ["AWS-01", "AWS-02", "AWS-03", "GH-01", "GW-01", "GW-02", "GW-03", "GW-04"],
  },
  {
    key: "change-management",
    title: "Change Management Policy",
    purpose: "How code and infrastructure changes are reviewed, approved and shipped.",
    criteria: ["CC8.1"],
    outline: ["Purpose and scope", "Code review", "Protected branches", "Emergency changes"],
    tests: ["GH-02", "GH-03", "GH-04"],
  },
  {
    key: "incident-response",
    title: "Incident Response Policy",
    purpose: "How security incidents are detected, handled, communicated and learned from.",
    criteria: ["CC7.3", "CC7.4", "CC7.5"],
    outline: ["Purpose and scope", "Detection", "Response steps", "Communication", "Post-incident review"],
    tests: ["AWS-06", "AWS-07"],
  },
  {
    key: "business-continuity",
    title: "Backup and Disaster Recovery Policy",
    purpose: "How data is backed up and how service is restored after a failure.",
    criteria: ["A1.2", "A1.3", "CC9.1"],
    outline: ["Purpose and scope", "Backups", "Restore testing", "Recovery objectives"],
    tests: ["AWS-08"],
  },
  {
    key: "encryption",
    title: "Encryption and Key Management Policy",
    purpose: "How data is encrypted at rest and in transit, and how keys are managed.",
    criteria: ["CC6.1", "CC6.7"],
    outline: ["Purpose and scope", "Encryption at rest", "Encryption in transit", "Key management"],
    tests: ["AWS-04", "AWS-05"],
  },
  {
    key: "vulnerability-management",
    title: "Vulnerability Management Policy",
    purpose: "How vulnerabilities in code, dependencies and infrastructure are found and fixed.",
    criteria: ["CC7.1"],
    outline: ["Purpose and scope", "Finding vulnerabilities", "Fix timelines", "Secrets"],
    tests: ["GH-05", "GH-06", "AWS-07"],
  },
  {
    key: "logging-monitoring",
    title: "Logging and Monitoring Policy",
    purpose: "What is logged, how logs are protected, and who watches for anomalies.",
    criteria: ["CC7.2"],
    outline: ["Purpose and scope", "Audit logs", "Threat detection", "Log retention and integrity"],
    tests: ["AWS-06", "AWS-07"],
  },
  {
    key: "vendor-management",
    title: "Vendor Management Policy",
    purpose: "How third-party vendors that touch company or customer data are chosen and reviewed.",
    criteria: ["CC9.2"],
    outline: ["Purpose and scope", "Vendor selection", "Vendor review", "Offboarding vendors"],
    tests: [],
  },
  {
    key: "risk-assessment",
    title: "Risk Assessment Policy",
    purpose: "How security risks are identified, rated, treated and revisited.",
    criteria: ["CC3.1", "CC3.2", "CC3.3", "CC3.4"],
    outline: ["Purpose and scope", "Identifying risks", "Rating and treatment", "Review cadence"],
    tests: [],
  },
  {
    key: "acceptable-use",
    title: "Acceptable Use Policy",
    purpose: "What everyone at the company may and may not do with company systems and data.",
    criteria: ["CC1.4", "CC2.2"],
    outline: ["Purpose and scope", "Accounts and devices", "Data handling", "Reporting concerns"],
    tests: ["GW-01"],
  },
  {
    key: "data-classification",
    title: "Data Classification and Retention Policy",
    purpose: "How data is classified, who may access each class, and how long it is kept.",
    criteria: ["C1.1", "C1.2"],
    outline: ["Purpose and scope", "Classification levels", "Handling by level", "Retention and deletion"],
    tests: ["AWS-05", "AWS-08"],
  },
];

export const POLICY_KEYS = POLICIES.map((p) => p.key);
export const policyByKey = (key: string): PolicyTemplate | undefined => POLICIES.find((p) => p.key === key);

/** Where a citation's facts come from: the company profile, a connected integration, or a test's latest result. */
export const CitationSource = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("profile") }),
  z.object({ kind: z.literal("integration"), integration: z.enum(["aws", "github", "google"]) }),
  z.object({
    kind: z.literal("test"),
    testId: z.string().min(1),
    status: z.enum(["pass", "fail", "error", "not_applicable"]),
    evidenceId: z.uuid().nullable(),
    seq: z.string().nullable(),
  }),
]);
export type CitationSource = z.infer<typeof CitationSource>;

/** One [En] the draft may cite: the exact text the agent saw, and where it came from. */
export const PolicyCitation = z.object({ id: z.string().regex(/^E\d+$/), summary: z.string().min(1).max(600), source: CitationSource });
export type PolicyCitation = z.infer<typeof PolicyCitation>;

export const PolicySection = z.object({ heading: z.string().min(1).max(120), body_md: z.string().min(1).max(8000) });
export type PolicySection = z.infer<typeof PolicySection>;

/** "[OWNER TO CONFIRM: question]" markers left in a draft: a person answers each before approving. */
export const CONFIRM_MARKER = /\[OWNER TO CONFIRM:\s*([^\]]+)\]/g;
export const confirmMarkers = (sections: readonly PolicySection[]): string[] =>
  sections.flatMap((s) => [...s.body_md.matchAll(CONFIRM_MARKER)].map((m) => (m[1] ?? "").trim()));

/** "[E3]" and "[E3, E5]" style markers, as citation ids. */
export const citedIds = (text: string): string[] => [...text.matchAll(/\[(E\d+(?:\s*,\s*E\d+)*)\]/g)].flatMap((m) => (m[1] ?? "").split(/\s*,\s*/));
