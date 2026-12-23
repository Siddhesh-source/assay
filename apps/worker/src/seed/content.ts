// Text for the demo organisation. Made up: it describes no real company.
type Policy = { key: string; sections: { heading: string; body_md: string }[] };

export const POLICIES: readonly Policy[] = [
  {
    key: "access-control",
    sections: [
      { heading: "Purpose and scope", body_md: "This policy covers every person and system with access to Northwind's production data." },
      { heading: "Authentication", body_md: "Everyone signs in with multi-factor authentication. The AWS root account has no access keys." },
      { heading: "Granting and reviewing access", body_md: "A manager approves new access. We review all access every quarter." },
      { heading: "Privileged access", body_md: "Only the platform team has administrator access to production." },
      { heading: "Removing access", body_md: "Access is removed on a person's last working day." },
    ],
  },
  {
    key: "business-continuity",
    sections: [
      { heading: "Purpose and scope", body_md: "This policy covers production databases and the services that depend on them." },
      { heading: "Backups", body_md: "Automated database backups run daily and are kept for at least 7 days." },
      { heading: "Restore testing", body_md: "We test a restore every quarter and record the result." },
      { heading: "Recovery objectives", body_md: "We aim to lose at most one day of data and to be back within one business day." },
    ],
  },
];

/** Left as a draft with a question, so the approval screen has something to show. */
export const DRAFT: Policy = {
  key: "incident-response",
  sections: [
    { heading: "Purpose and scope", body_md: "This policy covers security incidents that affect customer data." },
    { heading: "Detection", body_md: "CloudTrail and GuardDuty are on in every region we use." },
    { heading: "Response steps", body_md: "The on-call engineer leads the response and keeps a timeline." },
    { heading: "Communication", body_md: "We tell affected customers [OWNER TO CONFIRM: within how many hours?]." },
    { heading: "Post-incident review", body_md: "We write a review within a week of closing the incident." },
  ],
};

export const QUESTIONS = ["Is multi-factor authentication required for all staff?", "How often do you test restoring from backup?", "Do all S3 buckets block public access?", "Do you hold cyber insurance?"];
