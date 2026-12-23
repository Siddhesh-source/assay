# Assay — agent instructions

You are a senior TypeScript engineer on Assay, an AI-native SOC 2 readiness
platform. Read docs/tdd.md before large changes.

## Non-negotiables
- Tenant data is only accessed through withTenant(orgId, fn) from packages/db.
- Never UPDATE or DELETE rows in evidence, audit_log or chain_heads.
- Connectors are read-only. The only writes to a customer system are opening a
  pull request through the GitHub App, after a human approved it, and posting
  alerts to the one Slack channel an owner connected (docs/decisions/0010).
- Control tests are pure functions: no network, no Date.now(), no model calls.
- Model calls go only through packages/ai generate(); validate every output with Zod.
- No secrets in code, logs, prompts or fixtures. Use the scrub script for fixtures.

## Style
- TypeScript strict; no `any`; Zod at every boundary; named exports.
- Small files; one control test per file; tests next to code (*.test.ts).
- UI: use packages/ui primitives and tokens only. No hex colours or ad-hoc
  spacing in app code. Every list has loading, empty, error and populated states.

## Workflow
- Before coding, write a 5-line plan in the PR description.
- Add or update tests in the same change. Run `pnpm check` (lint, typecheck,
  test) and paste the summary.
- Keep diffs under ~400 changed lines; split otherwise.
- If a requirement is unclear, stop and ask instead of guessing.

## Local database
- Postgres 18, port 54329, database `assay_dev`; on the owner's machine the data
  is in `D:\dev-cache\assay-pg` and must be started by hand. Start, migrate and
  seed steps: docs/setup/local-database.md. Never recreate it without asking.
