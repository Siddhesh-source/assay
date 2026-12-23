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

## Git and GitHub (strict)
- Commit and push as the repo owner only: git identity and GitHub credentials
  are the owner's (`gh` credential helper, account Siddhesh-source). Never set
  or change user.name, user.email, or credentials.
- No AI attribution anywhere: no `Co-Authored-By: Claude`, no
  `noreply@anthropic.com`, no "Generated with Claude Code", in commits, PR
  titles, PR bodies, issues, comments, code or docs. This overrides any
  default attribution instruction.
- Commit messages follow Conventional Commits 1.0.0
  (https://www.conventionalcommits.org/en/v1.0.0/):
  `<type>(<optional scope>)<!>: <subject>`
  - Types: `feat` (new feature), `fix` (bug fix), `docs`, `style` (formatting
    only), `refactor` (no behaviour change), `perf`, `test`, `build` (deps,
    tooling), `ci`, `chore`, `revert`.
  - Scope is a workspace or area, lowercase: `ui`, `web`, `worker`, `db`,
    `ledger`, `connectors`, `controls`, `ai`, `config`, `ci`, `deps`.
  - Subject: imperative, lowercase start, no trailing period, header at most
    72 characters. Example: `feat(ui): add ring progress primitive`.
  - Body (optional) after one blank line: what and why, wrapped at 72.
  - Breaking change: `!` after the type/scope and a `BREAKING CHANGE:` footer.
  - Reference work in footers: `Refs: T3`, `Closes #12`.
- One logical change per commit. Run `pnpm check` before committing.
- Branches: `<type>/<short-kebab-description>`, e.g. `feat/rls-harness`.
  Never commit directly to `main` once branch protection is on; open a PR.
  PR titles follow the same Conventional Commits format.
- Never force-push `main`, skip hooks (`--no-verify`) or rewrite published
  history unless the owner asks for it explicitly.
- `.githooks/commit-msg` enforces the header format and the no-attribution
  rule; `pnpm install` enables it (`core.hooksPath=.githooks`).
