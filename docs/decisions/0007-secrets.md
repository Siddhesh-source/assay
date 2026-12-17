# 0007: Customer tokens are sealed with KMS envelope encryption

Date: 2026-12-17 · Status: accepted · Ticket: T8

**What is sealed.** Long-lived customer credentials: today, the Google Workspace
refresh token. AWS needs none (we assume a role), and the GitHub App mints
short-lived installation tokens from our app key, so neither stores a token.

**How.** `sealSecret` in `packages/connectors/src/secrets.ts`:

- It asks KMS for a fresh 256-bit data key per secret and encrypts the token with
  AES-256-GCM.
- It stores only the KMS-wrapped data key, IV, tag and ciphertext, in
  `integrations.wrapped_secret`.
- The encryption context is `{ orgId, integrationId }`, and the same values are
  the GCM associated data.

The context makes KMS refuse to unwrap a key for any other org or integration,
and CloudTrail logs every decrypt with the org it was for.

**The key.** `alias/assay-secrets` in ap-south-1, symmetric, with yearly rotation.

- The account root administers it.
- Only the `assay-worker` role may `GenerateDataKey` and `Decrypt`, and only with
  exactly the `orgId` and `integrationId` context keys present.
- The web app seals tokens on OAuth callback with the same identity
  (`AWS_PROFILE=assay-worker` locally).
- Configure it with `ASSAY_KMS_KEY_ID=alias/assay-secrets` and
  `ASSAY_KMS_REGION=ap-south-1`.

**Tests** use `createMemoryKeyService`, which enforces the context the same way.
A live round trip against the real key passed when it was created; KMS refused
a decrypt with another org's context (`InvalidCiphertextException`).

**Not chosen.**
- A key from an environment variable: a leaked env file would expose every
  token, and it fails our own CC6 tests.
- One data key per org: a per-secret key costs one KMS call per seal and
  avoids storing and rotating org keys.
