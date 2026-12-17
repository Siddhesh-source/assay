# 0005: How an AWS account connects

Date: 2026-12-17 · Status: accepted · Ticket: T4

- **One external ID per integration**, 32 random bytes as hex, stored in
  `integrations.config` with the derived role ARN
  (`arn:aws:iam::<account>:role/AssayReadOnly`). Per integration is stricter than
  the TDD's "per org" and costs nothing. We store no AWS keys. The external ID is
  not a secret, but it must not be guessable.
- **The template is served from S3.** CloudFormation's quick-create link only
  accepts an S3 `templateURL`, so the link reads it from `ASSAY_AWS_TEMPLATE_URL`.
  Publishing `infra/customer/aws-role.yaml` there is a deploy step.
- **Verify** assumes the role with the external ID (15-minute session, 10 s
  timeout), then checks `GetCallerIdentity` returns the registered account.
  Errors are mapped to one plain sentence; raw AWS text is never shown.
- **No LocalStack test for the external ID.** LocalStack's community STS does not
  evaluate trust-policy conditions, so a wrong external ID would pass there. The
  confused-deputy check is a unit test against a fake STS that enforces the
  condition the way AWS does. The template test pins the condition itself.
- **Commercial partition only** (`arn:aws:`) for now; GovCloud and China need a
  different principal and template URL.
