/**
 * What a finding is called until the explainer has written its headline. A test's title says what
 * should be true ("Secret scanning enabled"), which reads as good news on a list of failures.
 */
export const FAILING_HEADLINES: Readonly<Record<string, string>> = {
  "AWS-01": "Root account has no MFA or still has access keys",
  "AWS-02": "IAM user can sign in to the console without MFA",
  "AWS-03": "IAM access key is over 90 days old",
  "AWS-04": "RDS instance isn't encrypted at rest",
  "AWS-05": "S3 bucket allows public access or doesn't encrypt by default",
  "AWS-06": "CloudTrail doesn't cover every region with log validation",
  "AWS-07": "GuardDuty isn't enabled",
  "AWS-08": "RDS backups are off or kept for less than 7 days",
  "GH-01": "Organisation member has no 2FA",
  "GH-02": "Default branch can be changed without an approving review",
  "GH-03": "Force pushes to the default branch are allowed",
  "GH-04": "Pull request was merged without an approval",
  "GH-05": "Dependabot alerts are off, or a critical one is over 30 days old",
  "GH-06": "Secret scanning is off",
  "GW-01": "Active user has no 2-step verification",
  "GW-02": "Departed person still has an active account",
  "GW-03": "More than 3 people hold admin roles",
  "GW-04": "Active account hasn't been used for 90 days",
};
