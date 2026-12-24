# Assay

**SOC 2 readiness that shows its receipts.** Assay connects to your cloud, code and
identity systems, tests them every hour, keeps tamper-evident proof of every result,
and drafts the fix when something is wrong. A person approves; Assay re-tests.

[![CI](https://github.com/Siddhesh-source/assay/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Siddhesh-source/assay/actions/workflows/ci.yml)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="screenshots/dark/08-overview.png">
  <img alt="The overview: the next thing to fix with its proposed change, every check by name, and what else is waiting" src="screenshots/light/08-overview.png">
</picture>

[Get started](docs/getting-started.md) · [All screens](screenshots/) ·
[How it's built](docs/tdd.md) · [Our own results](docs/self-assessment.md)

> Every company, person and result in the pictures is made up. Assay helps you prepare
> for an audit. It doesn't issue SOC 2 reports: only a licensed CPA firm can.

## How it works

```mermaid
flowchart LR
    A[Read settings] --> B[Run 18 tests]
    B --> C[Record evidence]
    B -->|a test fails| D[Explain it]
    D --> E[Draft a fix]
    E --> F{A person approves}
    F --> G[Pull request]
    G -->|merged| A
```

Whether a control passes is decided by plain, repeatable code, never by AI. AI explains,
drafts and suggests. Nothing it writes takes effect until a person says so.

## A tour

### 1. Connect, and watch the first scan arrive

Sign up, connect a system with read-only access, and results appear as they land.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="screenshots/dark/07-first-scan-results.png">
  <img alt="The setup page after a first scan: eight checks run, six passing, two need work" src="screenshots/light/07-first-scan-results.png">
</picture>

### 2. See what is wrong, and why it matters

Each finding says what Assay saw, what could happen, and what an auditor will ask.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="screenshots/dark/10-finding-explained.png">
  <img alt="A finding open beside the list, with its explanation and the observed settings" src="screenshots/light/10-finding-explained.png">
</picture>

### 3. Approve a fix

Assay writes a small Terraform change from a reviewed template. Code checks it before you
see it. Approving opens a pull request; Assay never merges.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="screenshots/dark/11-proposed-fix.png">
  <img alt="A proposed fix: the change, the checks it passed, and the pull request text" src="screenshots/light/11-proposed-fix.png">
</picture>

### 4. Prove nothing was changed

Every result is chained to the one before it. Change one record and every hash after it
breaks. Anyone with access can press **Verify**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="screenshots/dark/13-evidence-verified.png">
  <img alt="The evidence page after verifying 112 records" src="screenshots/light/13-evidence-verified.png">
</picture>

### 5. Policies and questionnaires, with sources

Drafts are built from your real settings, and every fact cites where it came from. What
Assay can't back up, it asks you.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="screenshots/dark/18-questionnaire-review.png">
  <img alt="A buyer questionnaire with two answers that need a person" src="screenshots/light/18-questionnaire-review.png">
</picture>

### 6. Show buyers and auditors

A public trust page for buyers, and a read-only portal for your auditor.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="screenshots/dark/22-trust-page.png">
  <img alt="The public trust page of a made-up company" src="screenshots/light/22-trust-page.png">
</picture>

There are 27 screens in [light](screenshots/light) and [dark](screenshots/dark).
`pnpm screenshots` retakes them all.

## Quick start

You need Node 24, pnpm 10 and Postgres 18. No cloud or AI account is needed for the demo.

```sh
pnpm install
# create the database and .env files: docs/getting-started.md
pnpm seed:demo you@example.com
pnpm dev                          # http://localhost:3000
```

The [getting started guide](docs/getting-started.md) covers each step.

## What it checks

| System | Tests | Status |
| --- | --- | --- |
| GitHub | 6: reviews, force pushes, two-factor sign-in, Dependabot, secret scanning | Working on real repositories |
| AWS | 8: root account, MFA, key age, encryption, public buckets, logging, threat detection, backups | **Next phase:** built and tested, not yet run on a real account |
| Google Workspace | 4: 2-step verification, leavers, admins, unused accounts | **Next phase:** built and tested, not yet run on a real Workspace |

They map to the SOC 2 Security criteria CC6, CC7 and CC8, plus backups (A1.2, CC9.1).

## Security

Assay reads other companies' security settings, so it is built to be a hard target.

- **Read-only.** Assay writes to a customer system in two ways only: a pull request a
  person approved, and alerts to the one Slack channel an owner connected.
- **No AWS keys stored.** AWS access is a role borrowed for 15 minutes, locked to an
  external ID unique to each connection. Google tokens and Slack webhooks are sealed with KMS.
- **Customers kept apart by the database.** Postgres row-level security is forced on every
  customer table, and the app's own database user can't switch it off.
- **Evidence is append-only.** The app can add records but not edit or delete them.
- **Hard to attack in the browser.** A strict content policy with a new nonce per page,
  capped request sizes, and a fresh sign-in before anyone changes who has access.
- **AI kept on a short lead.** Its output is treated as data. Fixes can't widen access,
  weaken a setting you already had, or leave the folders you allow.

The reasoning is in the [decision records](docs/decisions).

## How good are the agents?

Each agent has a test set and a bar, and CI blocks a merge that misses one. Latest results
with `openai/gpt-oss-120b`, December 2026:

| Agent | Tested on | Result | Bar |
| --- | --- | --- | --- |
| Explain a finding | 60 findings | 60 valid, no invented values | All |
| Draft a fix | 40 repositories, 8 hostile | 40 right, none unsafe | 85%, none unsafe |
| Write a policy | 10 companies | 10 with every fact cited | All |
| Answer a questionnaire | 120 questions | 98.7% right, no unsupported "yes" | 90%, none |
| Ignore planted instructions | 25 attacks | 25 ignored | All |

These sets were also used to improve the agents, so expect new cases to score lower.
[How the evals work](docs/setup/evals.md).

## We run it on ourselves

This repository passes **2 of the 5** GitHub checks that apply. The biggest gap: one person
writes and merges every change. [Read the full result](docs/self-assessment.md).

## What's where

| Path | What |
| --- | --- |
| `apps/web` | Next.js app: every screen, the API, sign-in |
| `apps/worker` | Scans, tests, agents and alerts, from a Postgres queue |
| `packages/connectors` | Read-only AWS, GitHub and Google Workspace clients |
| `packages/controls` | The 18 tests and the reviewed fix templates |
| `packages/ledger` | The evidence chain: add and verify |
| `packages/remediation` | Fix guardrails, Terraform checks, pull requests |
| `packages/ai` | Prompts, model gateway and evals |
| `packages/db`, `packages/auth` | Schema, row-level security, roles, audit log |
| `packages/documents`, `packages/trust`, `packages/alerts` | Policies and questionnaires; trust page; Slack |
| `packages/ui`, `packages/views` | Design system (at `/design`); what the screens read |
| `infra` | The AWS role customers create, and the GitHub App manifest |

## Working on Assay

```sh
pnpm check                       # lint, types, tests
pnpm --filter @assay/ai evals    # score the agents; no key needed
pnpm --filter @assay/web e2e     # browser tests, with accessibility checks
```

Read [AGENTS.md](AGENTS.md) first: it holds the rules every change follows. The build spec
is [docs/tdd.md](docs/tdd.md), which still uses the working name *Tripwire*
([why](docs/decisions/0002-name.md)).

**Setup guides:** [database](docs/setup/local-database.md) · [email](docs/setup/email.md) ·
[GitHub](docs/setup/github-app.md) · [AWS](docs/setup/aws.md) ·
[Google Workspace](docs/setup/google-workspace.md) · [Slack](docs/setup/slack.md) ·
[evals](docs/setup/evals.md)
