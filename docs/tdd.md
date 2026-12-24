# Tripwire technical design document

Dec 16, 2026 · @Jayesh

## Purpose and how to use this document

This is the build spec for the Tripwire MVP: one engineer (with coding agents) ships a working detect, record, fix and re-test loop for SOC 2 Security controls in 12 weeks. The product case lives in the [project scope doc](https://claude.ai/artifact/8VbBwtCdziJ2tGMV9xkML5); this doc says exactly how to build it.

**Who it is written for.** An engineer who owns the whole stack, and a product designer holding the bar for a premium interface. Where a choice is made, the reason is one line beside it, so you can overturn it knowingly.

**How to use it.**

1. Read sections 2 to 10 once before writing code; they fix names, tables and interfaces every ticket depends on.
2. Read sections 11 to 13 before touching any screen. The design rules are requirements, not suggestions.
3. Work the tickets in section 17 in order. Each has a ready-to-paste prompt for a coding agent and acceptance checks you run yourself.
4. Tick the definition-of-done list in section 18 before calling a milestone finished.

**Scope of the MVP.** AWS, GitHub and Google Workspace connectors; 20 deterministic control tests mapped to CC6, CC7 and CC8; a hash-chained evidence ledger; a remediation agent that only opens pull requests; policy and questionnaire drafting with citations; a dashboard, auditor view and public trust page.

**Out of scope.** Issuing SOC 2 reports (only a licensed CPA firm can), write access to customer infrastructure, frameworks other than SOC 2, mobile apps, and billing.

**Conventions.** TypeScript everywhere; `snake_case` in SQL, `camelCase` in code; times stored in UTC; IDs are UUIDv7 so they sort by creation time. “Must” is a requirement; “should” is a default you may change with a written reason in the decision log (`docs/decisions/`).

## Architecture and repository layout

Tripwire runs as two processes over one Postgres database: a Next.js web app that serves people, and a worker that does everything slow or risky. Keeping all customer-system calls in the worker means the web tier never holds a customer credential.

*Diagram: One web app, one worker, one database (Runtime architecture · 2 processes, 3 stores, 5 external services)*

The web app enqueues jobs and reads results; the worker runs connectors, tests and agents and writes evidence. Postgres is the queue as well as the store, so there is no extra broker to run.

**Monorepo layout** (pnpm workspaces and Turborepo):

```text
assay/
  apps/
    web/                 Next.js App Router: UI, route handlers, auth
    worker/              Node service: pg-boss consumers
  packages/
    db/                  Drizzle schema, migrations, RLS policies, seed
    ledger/              append + verify for the evidence hash chain
    connectors/          aws/, github/, google/ — typed read-only clients
    controls/            control tests, one file per test, plus registry
    ai/                  model gateway, prompts/, output schemas, evals/
    ui/                  design tokens, primitives, icons
    config/              eslint, tsconfig, tailwind preset
  infra/
    customer/            CloudFormation + Terraform for the customer IAM role
    platform/            Terraform for our own cloud
  docs/decisions/        one markdown file per architecture decision
```

| Process | Runs | Talks to | Scales by |
| --- | --- | --- | --- |
| `apps/web` | Pages, route handlers, server actions | Postgres, object storage (signed URLs) | Serverless instances |
| `apps/worker` | Queue consumers: `sync.*`, `test.*`, `agent.*`, `notify.*` | Postgres, object storage, KMS, customer APIs, model gateway | More replicas; per-queue concurrency |
| Cron (in worker) | Hourly test sweep, nightly chain-head publish, token refresh | Postgres | Single leader via advisory lock |

**Rule.** Packages never import from `apps/`. `packages/connectors` must not import `packages/ai`: model code never touches raw credentials.

## Tech stack decisions

The stack is one language (TypeScript) on boring, free-tier-friendly infrastructure, so the novelty budget goes to the ledger, the agents and the interface. Pin the latest stable major of each tool on day one and record the versions in `docs/decisions/0001-stack.md`.

| Layer | Choice | Why this | Rejected and why |
| --- | --- | --- | --- |
| Language | TypeScript, strict mode, Node LTS | One language for UI, API, workers and tests | Go workers: faster, but two toolchains for one person |
| Web framework | Next.js (App Router), React Server Components | Server-rendered dashboards, route handlers, one deploy | Remix: fine, smaller ecosystem for auth and UI kits |
| Styling | Tailwind CSS with our own token preset; Radix primitives | Accessible behaviour without a look we must fight | A full component kit: makes the product look like everyone else’s |
| Motion | Motion (formerly Framer Motion), CSS for the simple cases | Spring physics for the few moments that matter | GSAP: more than we need |
| Database | PostgreSQL 16+ (Neon or Supabase free tier) | Row-level security, JSONB, advisory locks, one store | A document store: no RLS, no joins for audit queries |
| ORM and migrations | Drizzle ORM + drizzle-kit; RLS written as raw SQL migrations | Typed queries, SQL stays visible | Prisma: weaker fit for RLS session variables |
| Job queue | pg-boss (on the same Postgres) | Retries, cron, singleton keys, no extra service | BullMQ + Redis: one more thing to run and secure; Temporal: overkill for MVP |
| Validation | Zod at every boundary (HTTP, queue payloads, model output) | One schema for types and runtime checks | io-ts: more ceremony |
| Auth | Auth.js or Better Auth with Google and GitHub sign-in, magic link fallback | Our users already have those accounts | Rolling our own sessions |
| Object storage | Cloudflare R2 (S3 API) | Free egress, S3-compatible SDK | S3: fine, egress costs on exports |
| Secrets | AWS KMS envelope encryption for customer tokens | Keys never leave KMS; audit trail of decrypts | Plain env vars: fails our own CC6 tests |
| AI | Own `packages/ai` gateway; providers behind one interface | Swap models freely; free tiers or open weights in dev | Hard-wiring one vendor SDK across the code |
| Hosting | Vercel (web), Fly.io or Railway (worker) | Free or near-free tiers; worker needs long-running processes | Lambda for the worker: 15-minute cap, cold starts |
| Observability | OpenTelemetry traces, Sentry errors, pino JSON logs | Trace one test run from enqueue to evidence | Console logs only |
| Testing | Vitest, Playwright, Testcontainers for Postgres, LocalStack for AWS | Real database and fake AWS in CI | Mocks of Postgres: hide RLS bugs |
| CI/CD | GitHub Actions; preview deploy per pull request | Free for public repos, close to the code | Separate CI vendor |

**Cost ceiling.** The MVP must run for under $25 a month until the first paying customer. If a choice breaks that, write a decision record first.

## Data model and row-level security

Every tenant-owned table carries `org_id`, and Postgres row-level security filters on it, so a missing `WHERE` clause in app code can never leak another customer’s data. Evidence tables are insert-only at the database level, not just by convention.

| Table | Holds | Written by | Mutable? |
| --- | --- | --- | --- |
| `orgs`, `users`, `memberships` | Tenants, people, roles (`owner`, `admin`, `engineer`, `auditor`) | web | Yes |
| `integrations` | One row per connected system; status, scopes, wrapped token | web, worker | Yes |
| `controls` | SOC 2 criteria we cover (CC6.1 …) and our plain-English name | seed | Seed only |
| `control_tests` | Test definitions: id, version, control mapping, severity | seed | New version = new row |
| `test_runs` | One execution of one test against one integration | worker | No |
| `evidence` | The hash-chained ledger record for a run | worker via `ledger` | **Never** |
| `findings` | Open problems derived from failing runs | worker | Status only |
| `remediations` | Proposed fixes, PR links, approvals | worker, web | Status only |
| `documents` | Policies and questionnaire answers with citations | worker, web | Versioned |
| `audit_log` | Every human and agent action in our product | both | **Never** |
| `chain_heads` | Daily published head hash per org | worker | **Never** |

**Core DDL** (`packages/db/migrations/0001_core.sql`):

```sql
create table orgs (
  id uuid primary key,
  name text not null,
  slug text unique not null,
  created_at timestamptz not null default now()
);

create table integrations (
  id uuid primary key,
  org_id uuid not null references orgs(id),
  kind text not null check (kind in ('aws','github','google')),
  external_ref text not null,          -- AWS account id, GitHub installation id, Workspace customer id
  status text not null default 'pending' check (status in ('pending','active','error','revoked')),
  wrapped_secret bytea,                -- KMS-encrypted; null for AWS (role-based)
  config jsonb not null default '{}',
  last_synced_at timestamptz,
  unique (org_id, kind, external_ref)
);

create table test_runs (
  id uuid primary key,
  org_id uuid not null references orgs(id),
  integration_id uuid not null references integrations(id),
  test_id text not null,               -- e.g. 'AWS-03'
  test_version int not null,
  status text not null check (status in ('pass','fail','error','not_applicable')),
  started_at timestamptz not null,
  finished_at timestamptz not null,
  summary jsonb not null              -- counts and failing resource ids, never secrets
);

create table evidence (
  seq bigint not null,                 -- per-org sequence, starts at 1
  org_id uuid not null references orgs(id),
  id uuid not null unique,
  test_run_id uuid not null references test_runs(id),
  payload_key text not null,           -- object-storage key of the raw API response
  payload_sha256 bytea not null,
  prev_hash bytea not null,
  hash bytea not null,
  recorded_at timestamptz not null,
  primary key (org_id, seq)
);

create table findings (
  id uuid primary key,
  org_id uuid not null references orgs(id),
  test_id text not null,
  resource_ref text not null,          -- ARN, repo full name, user email hash
  severity text not null check (severity in ('critical','high','medium','low')),
  status text not null default 'open' check (status in ('open','fix_proposed','resolved','accepted_risk')),
  first_seen_run uuid not null references test_runs(id),
  last_seen_run uuid not null references test_runs(id),
  resolved_by_run uuid references test_runs(id),
  unique (org_id, test_id, resource_ref)
);
```

**Row-level security** (`0002_rls.sql`). The app connects as role `app_user` (no `BYPASSRLS`), and every request or job sets the tenant in a transaction-local setting:

```sql
alter table integrations enable row level security;
alter table integrations force row level security;
create policy tenant_isolation on integrations
  using (org_id = current_setting('app.org_id')::uuid)
  with check (org_id = current_setting('app.org_id')::uuid);
-- repeat for every table with org_id (a migration test fails if one is missing)

-- evidence and audit_log are append-only for the app role
revoke update, delete, truncate on evidence, audit_log, chain_heads from app_user;
create policy evidence_insert on evidence for insert
  with check (org_id = current_setting('app.org_id')::uuid);
create policy evidence_read on evidence for select
  using (org_id = current_setting('app.org_id')::uuid);
```

```ts
// packages/db/src/tenant.ts — the only way app code gets a DB handle
export async function withTenant<T>(orgId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`); // true = local to this transaction
    return fn(tx);
  });
}
```

**Rule.** Lint bans importing the raw `db` object outside `packages/db`; everything goes through `withTenant`. Migrations run as a separate `migrator` role that the app never holds.

## Evidence ledger

Each evidence record hashes the previous record’s hash, the raw payload’s hash and its own metadata, so changing or deleting any past record breaks every hash after it. Appends for one org are serialised with a Postgres advisory lock; a daily chain head is published so even we cannot silently rewrite history.

```latex
h_n = \mathrm{SHA256}\big(h_{n-1} \,\|\, \mathrm{SHA256}(\text{payload}_n) \,\|\, \text{canon}(\text{meta}_n)\big), \qquad h_0 = \mathrm{SHA256}(\text{org\_id})
```

**Append** (`packages/ledger/src/append.ts`):

```ts
import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize'; // RFC 8785 JSON canonicalisation

const sha256 = (...parts: (Buffer | string)[]) =>
  parts.reduce((h, p) => h.update(p), createHash('sha256')).digest();

export async function appendEvidence(tx: Tx, input: {
  orgId: string; testRunId: string; payload: unknown; recordedAt: Date;
}) {
  // 1. serialise appends per org (released at transaction end)
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${input.orgId}))`);

  // 2. store the raw payload first; its key is content-addressed
  const body = Buffer.from(canonicalize(input.payload)!);
  const payloadSha = sha256(body);
  const payloadKey = `org/${input.orgId}/evidence/${payloadSha.toString('hex')}.json`;
  await storage.putIfAbsent(payloadKey, body);

  // 3. read the head and chain onto it
  const head = await tx.query.evidence.findFirst({
    where: eq(evidence.orgId, input.orgId), orderBy: desc(evidence.seq),
  });
  const seq = (head?.seq ?? 0n) + 1n;
  const prevHash = head?.hash ?? sha256(input.orgId);
  const meta = canonicalize({ seq: seq.toString(), testRunId: input.testRunId,
                              recordedAt: input.recordedAt.toISOString() })!;
  const hash = sha256(prevHash, payloadSha, meta);

  await tx.insert(evidence).values({ seq, orgId: input.orgId, id: uuidv7(),
    testRunId: input.testRunId, payloadKey, payloadSha256: payloadSha,
    prevHash, hash, recordedAt: input.recordedAt });
  return { seq, hash };
}
```

**Verify** (`packages/ledger/src/verify.ts`) walks the chain in pages of 1,000 and returns the first broken `seq`, if any. It re-downloads each payload and checks its hash, so a swapped file in storage is caught too.

**Chain heads.** A nightly job writes `(org_id, date, seq, hash)` to `chain_heads`, shows it on the auditor portal and posts it to the customer’s Slack. An auditor can later check that today’s chain still contains that hash at that `seq`.

**Acceptance checks.**

- [ ] 10,000 appends from 20 concurrent workers produce a gapless `seq` and a chain that verifies.
- [ ] Changing one byte of one stored payload makes `verify` report exactly that `seq`.
- [ ] `UPDATE evidence ...` as `app_user` fails with a permission error.
- [ ] Re-running the same test with an identical payload stores the payload once but appends a new record (the time is evidence too).

## Connectors

Each connector is a typed, read-only client that returns plain snapshots; it never decides pass or fail. All three share one interface, so tests are written once against snapshots and unit-tested with recorded fixtures.

```ts
// packages/connectors/src/types.ts
export interface Connector<S> {
  kind: 'aws' | 'github' | 'google';
  verify(integration: Integration): Promise<{ ok: true } | { ok: false; reason: string }>;
  snapshot(integration: Integration, scope: SnapshotScope): Promise<S>; // pure read
}
```

### AWS: cross-account read-only role

The customer deploys one CloudFormation stack (a one-click “Launch stack” link) that creates a role our worker assumes with a per-org external ID. We store only the role ARN; there is no long-lived AWS key anywhere.

```yaml
# infra/customer/aws-role.yaml (excerpt)
Parameters:
  ExternalId: { Type: String }        # generated per org, shown in onboarding
Resources:
  TripwireReadOnly:
    Type: AWS::IAM::Role
    Properties:
      RoleName: TripwireReadOnly
      MaxSessionDuration: 3600
      AssumeRolePolicyDocument:
        Version: '2012-10-17'
        Statement:
          - Effect: Allow
            Principal: { AWS: arn:aws:iam::<TRIPWIRE_ACCOUNT_ID>:role/tripwire-worker }
            Action: sts:AssumeRole
            Condition: { StringEquals: { sts:ExternalId: !Ref ExternalId } }
      ManagedPolicyArns:
        - arn:aws:iam::aws:policy/SecurityAudit   # AWS-managed, read-only
```

- The worker calls STS `AssumeRole` per sync with a 15-minute session, then reads IAM, S3, CloudTrail, GuardDuty, RDS and EC2 configuration in each enabled region.
- Rate limits: one sync per account at a time (`singletonKey = integration id`), exponential backoff on throttling errors.
- `verify()` assumes the role and calls `GetCallerIdentity`; onboarding shows a green tick within 10 seconds or the exact error.

### GitHub: GitHub App

A GitHub App, not OAuth, because it is installed per organisation, picks repositories, and gets short-lived installation tokens.

| Permission | Level | Used for |
| --- | --- | --- |
| Metadata | Read | List repositories |
| Administration | Read | Branch protection, rulesets, collaborators |
| Contents | Read and write | Read config files; create fix branches (write only for remediation) |
| Pull requests | Read and write | Open fix PRs; read review history for change-management tests |
| Dependabot alerts, Secret scanning alerts | Read | Vulnerability-management tests |
| Organisation members | Read | Two-factor requirement, admin count |

Webhooks we subscribe to: `installation`, `installation_repositories`, `pull_request` (to see our fix PRs merged), `branch_protection_rule`, `repository`. A webhook only enqueues a re-test; it never writes evidence directly.

### Google Workspace: Admin SDK, read-only

OAuth with a super-admin consent, scopes limited to `admin.directory.user.readonly` and `admin.reports.audit.readonly`. The refresh token is encrypted with KMS before it touches the database.

- Users: `isEnrolledIn2Sv`, `isEnforcedIn2Sv`, `suspended`, `lastLoginTime`, `isAdmin`.
- Email addresses are hashed (`sha256(org_salt || email)`) in evidence summaries; the raw address is kept only in the encrypted payload.

**Fixture rule.** Every connector call used by a test has a recorded JSON fixture in `packages/connectors/fixtures/`, with secrets scrubbed by a script, not by hand.

## Control test engine

A control test is a pure function from a snapshot to a list of per-resource results: no network, no clock, no model. That makes every test deterministic, unit-testable with fixtures and explainable to an auditor line by line.

```ts
// packages/controls/src/types.ts
export type Severity = 'critical' | 'high' | 'medium' | 'low';

export interface ResourceResult {
  resourceRef: string;            // 'arn:aws:s3:::acme-logs', 'acme/api', 'user:9f2c…'
  status: 'pass' | 'fail' | 'not_applicable';
  observed: Record<string, unknown>; // the exact fields the decision used
  reason: string;                  // one sentence, written for an engineer
}

export interface ControlTest<S> {
  id: string;                      // 'AWS-03'
  version: number;                 // bump on any logic change
  title: string;                   // 'S3 buckets block public access'
  criteria: string[];              // ['CC6.1', 'CC6.6']
  severity: Severity;
  connector: 'aws' | 'github' | 'google';
  fixable: boolean;                // a remediation template exists
  run(snapshot: S): ResourceResult[];
}
```

**Example: AWS-03**, S3 public access (`packages/controls/src/aws/aws-03-s3-public-access.ts`):

```ts
export const AWS_03: ControlTest<AwsSnapshot> = {
  id: 'AWS-03', version: 1,
  title: 'S3 buckets block public access',
  criteria: ['CC6.1', 'CC6.6'], severity: 'high', connector: 'aws', fixable: true,
  run: (snap) => snap.s3.buckets.map((b) => {
    const pab = b.publicAccessBlock ?? snap.s3.accountPublicAccessBlock;
    const blocked = !!pab && pab.BlockPublicAcls && pab.IgnorePublicAcls
      && pab.BlockPublicPolicy && pab.RestrictPublicBuckets;
    return {
      resourceRef: `arn:aws:s3:::${b.name}`,
      status: blocked ? 'pass' : 'fail',
      observed: { publicAccessBlock: pab ?? null, source: b.publicAccessBlock ? 'bucket' : 'account' },
      reason: blocked
        ? 'All four public access block settings are on.'
        : 'At least one public access block setting is off, so this bucket could be made public.',
    };
  }),
};
```

**Run pipeline** (one `test.run` job per integration per sweep):

1. Load the latest snapshot for the integration (taken by `sync.<kind>` at most 10 minutes earlier, else take a new one).
2. Run every enabled test for that connector; a thrown error becomes status `error` for that test, never a crash of the job.
3. For each test, write one `test_runs` row and append one evidence record whose payload is `{ test, version, snapshotSlice, results }`.
4. Reconcile findings: a failing `(test_id, resource_ref)` opens or refreshes a finding; a passing one resolves it and records `resolved_by_run`.
5. Enqueue `notify.drift` for findings that changed state, and `agent.explain` for new ones.

**Test catalogue rules.**

- One file per test, registered in `packages/controls/src/registry.ts`; the registry is the source for the controls page.
- Each test ships with at least one passing and one failing fixture, and a snapshot test of its `reason` text.
- A logic change bumps `version`; old runs keep their version, so an auditor sees which rule judged which day.

## Jobs, scheduling and retries

All background work goes through pg-boss queues on the main Postgres; every job is idempotent and carries `orgId`, so a retry or a duplicate never double-writes. Queue payloads are Zod-validated on both send and receive.

| Queue | Payload | Trigger | Concurrency | Retries | Singleton key |
| --- | --- | --- | --- | --- | --- |
| `sync.aws` / `sync.github` / `sync.google` | `{ orgId, integrationId }` | Sweep, webhook, “Re-check” button | 4 per worker | 5, exponential backoff | `integrationId` |
| `test.run` | `{ orgId, integrationId, snapshotId }` | After each sync | 8 | 3 | `integrationId` |
| `agent.explain` | `{ orgId, findingId }` | New finding | 2 | 2 | `findingId` |
| `agent.remediate` | `{ orgId, findingId, requestedBy }` | User clicks “Draft fix” | 2 | 1 (then human sees error) | `findingId` |
| `agent.policy` / `agent.questionnaire` | `{ orgId, documentId }` | User action | 1 | 1 | `documentId` |
| `notify.drift` / `notify.digest` | `{ orgId, findingIds }` | Finding state change, Monday 09:00 local | 4 | 5 | none |
| `ledger.publish-head` | `{ orgId }` | Daily 00:05 UTC | 1 | 5 | `orgId` + date |

```ts
// apps/worker/src/main.ts (shape)
const boss = new PgBoss(process.env.DATABASE_URL!);
await boss.start();
for (const q of QUEUES) await boss.createQueue(q.name, q.options);

await boss.schedule('sweep.hourly', '7 * * * *');      // fan-out job, minute 7 to avoid :00 spikes
await boss.work('sweep.hourly', async () => {
  for (const i of await listActiveIntegrations())
    await boss.send(`sync.${i.kind}`, { orgId: i.orgId, integrationId: i.id },
                    { singletonKey: i.id, retryLimit: 5, retryBackoff: true });
});

await boss.work('test.run', { batchSize: 1 }, async ([job]) => {
  const data = TestRunJob.parse(job.data);              // Zod
  await withTenant(data.orgId, (tx) => runTests(tx, data));
});
```

**Rules.**

- A handler that touches tenant data must wrap its body in `withTenant(job.data.orgId, …)`; a lint rule checks `work()` handlers for it.
- Jobs that fail all retries go to a dead-letter queue and show on an internal `/ops` page with the error and a “retry” button.
- Every job emits a trace span named after its queue, with `org.id` and `integration.id` attributes, so one sweep can be followed end to end.

## AI layer: gateway, agent prompts and guardrails

Models explain, draft and adapt; they never decide pass or fail and never act without a human click. Every model call goes through one gateway that validates the output against a schema, logs it, and refuses to send secrets.

### Model gateway (`packages/ai`)

```ts
export interface ModelProvider {
  name: string;                                   // 'openai-compatible', 'anthropic', 'ollama' …
  complete(req: { system: string; messages: Msg[]; maxTokens: number;
                  temperature: number; json?: boolean }): Promise<{ text: string; usage: Usage }>;
}

export async function generate<T>(agent: AgentSpec<T>, input: unknown, ctx: RunCtx): Promise<T> {
  const prompt = agent.render(agent.input.parse(input));     // Zod-validated input
  assertNoSecrets(prompt);                                    // regex + entropy scan; throws
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await providerFor(ctx.orgId, agent.tier).complete({ ...prompt, json: true });
    const parsed = agent.output.safeParse(tryJson(res.text));
    await logAgentRun(ctx, agent, prompt, res, parsed.success); // agent_runs table, 90-day retention
    if (parsed.success) return parsed.data;
    prompt.messages.push(repairMessage(parsed.error));         // one repair round, then fail
  }
  throw new AgentOutputError(agent.id);
}
```

- **Tiers.** `fast` (explanations, summaries) and `careful` (code patches, policies). In development both map to free tiers or a local open-weights model; customers can later pick a provider per tier.
- **Prompts live in files**, `packages/ai/prompts/<agent>.md`, versioned with the code; `agent_runs` stores the prompt version used.
- **Temperature** 0.2 for everything that produces code or answers; 0.5 for policy prose.

### Agent 1: Finding explainer (`agent.explain`)

```text
SYSTEM
You explain one failing security check to a busy software engineer at a startup.
You are given the check's id, title, the SOC 2 criteria it maps to, and the exact
observed configuration as JSON. Use only that input. Do not guess values that are
not in it.

Write for someone who knows their cloud but not compliance jargon.
Return JSON only, matching this shape:
{
  "headline": string,          // <= 70 chars, plain words, no criteria ids
  "why_it_matters": string,    // 1-2 sentences: the concrete risk, not the rule
  "what_we_saw": string,       // 1 sentence quoting the observed field names and values
  "auditor_angle": string,     // 1 sentence: which criterion and what an auditor asks for
  "effort": "minutes" | "hours" | "days"
}
Never claim the company is or is not "SOC 2 compliant". Only an auditor decides that.

USER
<check>{{test.id}} {{test.title}} — criteria {{test.criteria}}</check>
<observed>{{result.observed | json}}</observed>
<resource>{{result.resourceRef}}</resource>
```

### Agent 2: Remediation (`agent.remediate`)

The fix is template-first: each fixable test has a reviewed Terraform template in `packages/controls/remediations/`. The model’s job is only to place that template correctly in the customer’s repository and match its style.

*Diagram: No fix reaches a customer repo without a human (Remediation flow · 1 decision, 1 human gate)*

```text
SYSTEM
You prepare a minimal Terraform change that fixes one failing security check.

You receive: the check, the observed configuration, a REMEDIATION TEMPLATE written
and reviewed by our security team, and up to 5 files from the customer's repository
that define the affected resource.

Rules, all mandatory:
1. Change only what the template changes. Do not refactor, rename, reformat or
   "improve" anything else.
2. Edit existing files when the resource is defined there; add a new file only if
   the template says so.
3. Keep the repository's style: module layout, naming, variable usage, comments.
4. Never add IAM actions or principals, never use "*" in actions or resources,
   never weaken an existing setting.
5. If the resource is not clearly defined in the files given, or the fix needs a
   decision a human must make, return status "needs_human" with the reason.
6. Output JSON only:
{
  "status": "ok" | "needs_human",
  "reason": string,                       // required when needs_human
  "edits": [{ "path": string, "before": string, "after": string }],
  "pr_title": string,                     // "fix(security): <what>", <= 72 chars
  "pr_body": string,                      // markdown: what, why, how to verify, rollback
  "risk": "low" | "medium" | "high"       // chance this change disrupts production
}

USER
<check>{{test.id}} {{test.title}}</check>
<observed>{{result.observed | json}}</observed>
<template>{{template}}</template>
{{#each files}}<file path="{{path}}">{{content}}</file>{{/each}}
```

**Guardrails applied after the model, in code, before a human sees the diff:**

- [ ] Every `edits[].before` must match the file exactly once (else `needs_human`).
- [ ] Only paths ending in `.tf` or `.tfvars` inside the repo’s allowlisted IaC folders.
- [ ] Diff at most 60 changed lines.
- [ ] No protection the customer already had is lost or lowered (KMS keys, longer backups, more reviewers).
- [ ] `terraform fmt -check` and `terraform validate` pass in a sandbox container with no cloud credentials.
- [ ] An IAM-diff check parses before and after and rejects any widened action, resource or principal.
- [ ] One automatic repair attempt on failure, then the engineer sees the failure reason instead of a PR.

### Agent 3: Policy writer (`agent.policy`)

```text
SYSTEM
You draft one security policy for a startup preparing for SOC 2.
Base every factual statement about the company on the EVIDENCE list. Each sentence
that states a fact about the company must end with citation markers like [E3].
Where evidence is missing, write "[OWNER TO CONFIRM: <question>]" instead of guessing.
Plain English, second person plural ("we"), no legalese, under 900 words.
Return JSON: { "title": string, "sections": [{ "heading": string, "body_md": string }],
               "open_questions": string[] }

USER
<policy>{{policy.kind}}</policy>   e.g. Access Control, Change Management
<company>{{org.name}}, {{org.headcount}} people, stack: {{org.stack}}</company>
<evidence>{{#each evidence}}[E{{n}}] {{summary}}{{/each}}</evidence>
```

A post-check rejects any sentence that names a tool, number or setting not present in the cited evidence.

> **Superseded in T13 by [decision 0008](decisions/0008-policy-pipeline.md).** The prompt above is the original sketch. The agent now returns structured sentences (fact, rule or question) with citations and verbatim quotes. Code verifies each sentence, a judge agent checks cited sentences against their evidence, only failing sentences are repaired, and anything still unsupported becomes an owner question. The live prompts are `packages/ai/prompts/policy*.md` and `prompts/skills/`.

### Agent 4: Questionnaire answerer (`agent.questionnaire`)

```text
SYSTEM
You answer security questionnaire questions from customers' procurement teams.
Answer ONLY from the SOURCES (approved policies, test results, previous approved
answers). For each question return:
{ "answer": "yes" | "no" | "partial" | "unknown",
  "text": string,              // <= 60 words, factual, no marketing
  "citations": string[],       // source ids used; empty only when answer is "unknown"
  "confidence": number }       // 0-1, your honest estimate
If the sources do not settle it, answer "unknown". An unknown is better than a
wrong yes.
```

Answers below 0.7 confidence or with no citations are routed to a human and never auto-filled.

**Agent run table.** `agent_runs(id, org_id, agent, prompt_version, provider, model, input_sha256, output jsonb, valid bool, tokens_in, tokens_out, latency_ms, created_at)`; inputs are stored hashed, not in full, unless the org opts in to debugging.

## API design

The UI talks to typed route handlers under `/api/v1`, and the same API is what a CLI or customer automation would use later. Every route declares its Zod input, its output, and the roles allowed; a test fails if a route has no role list.

| Method and path | Purpose | Roles | Notes |
| --- | --- | --- | --- |
| `POST /api/v1/integrations/aws` | Register an AWS account; returns external ID and stack link | owner, admin | Status `pending` until verify passes |
| `POST /api/v1/integrations/:id/verify` | Test the connection now | owner, admin | Synchronous, 10 s timeout |
| `POST /api/v1/integrations/:id/sync` | Run a sync and tests now | owner, admin, engineer | Returns job id, or null when one is already waiting; rate limit 1 per 2 min |
| `GET /api/v1/controls` | Controls with pass/fail counts and trend | all members, auditor | Cached 30 s |
| `GET /api/v1/findings?status=&severity=&cursor=` | Paged findings | all members, auditor | Cursor = UUIDv7 |
| `GET /api/v1/findings/:id` | Finding, explanation, history, evidence links | all members, auditor |  |
| `POST /api/v1/findings/:id/remediations` | Ask the agent to draft a fix | owner, admin, engineer | Enqueues `agent.remediate` |
| `POST /api/v1/remediations/:id/approve` | Approve the diff and open the PR | owner, admin, engineer | Writes `audit_log`; idempotent |
| `POST /api/v1/findings/:id/accept-risk` | Accept with reason and expiry | owner | Expiry at most 180 days |
| `GET /api/v1/evidence/:id` | Evidence record plus signed URL for the payload | all members, auditor | URL valid 5 min |
| `GET /api/v1/ledger/verify` | Run a chain verification | owner, auditor | Streams progress |
| `POST /api/v1/documents` | Start a policy or questionnaire draft | owner, admin | Enqueues agent |
| `GET /trust/:slug` | Public trust page data | public | Only fields the org marked public |
| `POST /api/webhooks/github` | GitHub App webhooks | signature | HMAC verified before parsing |

**Error format** (every non-2xx):

```json
{ "error": { "code": "integration_unverified", "message": "Connect AWS before running tests.", "requestId": "01J…" } }
```

**Realtime.** The dashboard subscribes to `GET /api/v1/events` (server-sent events) for `run.finished`, `finding.changed` and `remediation.updated`, fed by Postgres `LISTEN/NOTIFY`. No websockets in the MVP.

**Auditor access.** An auditor is a member with role `auditor`, read-only on every route, invited for a fixed window (for example the observation period plus 60 days). Every auditor request is written to `audit_log`.

## Design direction

Tripwire should feel like a precision instrument, not a compliance portal: calm by default, exact when something breaks. Competitors paint dashboards red and green until nothing stands out; we keep the screen quiet so the one real problem is impossible to miss.

**Concept: do the next thing, with the proof beside it** (decision 0015). Warm neutrals, ink-dark type, one type family. A screen leads with what needs a person, and what backs it up (the proposed change, or what the check saw) sits next to it on a deep green ground, the same in light and dark. The brief, with before and after pictures, is [dashboard-redesign.md](design/dashboard-redesign.md).

### Principles (use these to settle design arguments)

1. **One loud thing per screen.** Colour is spent only on state that needs action. A page with three red elements has a design bug.
2. **Show the receipt.** Every claim (“MFA enforced”) is one click from the raw evidence and its hash. Never a bare green tick.
3. **Engineer speed.** Keyboard first (`⌘K` command bar, `j/k` through findings, `f` to draft a fix), dense where engineers work, spacious where buyers look.
4. **Earned delight.** Motion and flourish are reserved for moments of progress: a fix merging, a control turning green, a chain verifying.
5. **Plain words.** “Two people can push to main without review”, not “CC8.1 deficiency detected”. Criteria ids sit in small type underneath.

### Typography

| Role | Typeface | Size / line height | Use |
| --- | --- | --- | --- |
| Display | Hanken Grotesk (free), weight 450 | figures 52/52, the next step 34/40, page title 28/34 | What the screen is about |
| UI | Hanken Grotesk | 22/28 panel titles, 16/22 section headings at 600, 15/24 reading text, 14/20 body, 13/18 dense tables | Everything in the app |
| Mono | JetBrains Mono (free), ligatures off | 12.5/18 | Hashes, ARNs, diffs, evidence JSON, keyboard hints |

Rules: weights 400, 450 (large type), 500 and 600 only; letter-spacing tightens as type grows; numbers in tables always tabular; never more than two sizes in one card.

### Colour tokens

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `rail` | #F1EEE6 | #0A0908 | Navigation |
| `bg` | #F8F6F1 | #0F0E0C | The page |
| `surface` | #FFFFFF | #1B1916 | Panels |
| `band` | #F4F1EA | #24211D | Table heads, wells |
| `ink` | #1B1A17 | #F4F0E7 | Primary text; fills the primary button |
| `ink-muted` | #645F55 | #ABA497 | Secondary text, criteria ids |
| `line` | #E5E0D5 | #322E28 | Panel edges, table rules (1 px) |
| `line-strong` | #CBC4B5 | #4D483F | Edges of controls |
| `accent` | #0D5C63 | #83CBC6 | Links, focus ring, selection, chart line |
| `pass` | #17704A | #6FCF9A | Passing |
| `warn` | #855000 | #E9B25C | Expiring accepted risk, stale integration |
| `critical` | #B03A20 | #FF8A70 | Critical or high failing finding only |

`stone` #152E2C is the proof ground, the same in both themes, and always carries the dark theme's text colours (`Proof` in packages/ui). The logo, landing page and sign-in share it, with `stone-deep` #0D1F1E, `on-stone` #F3F0E8, `on-stone-muted` #A9BDB6, `stone-line` #2F4D49 and `metal` #E2B659. Metal is for the brand and the landing page, never the app.

Check every text/background pair against WCAG 2.2 AA (4.5:1 body, 3:1 large and UI) with a contrast tool before shipping; adjust the token, never the one-off component.

### Space, shape and depth

- 4 px base grid; component padding 12/16/24; page gutters 24 (app) and 32–64 (marketing).
- White panels on a warm page: 24 px inside, 20 px between, 32 px under the title. One panel per job; inside it, hairlines, never another box.
- Table rows are 48 px or taller, with dates and counts on the right. On a phone, columns fold under the row's title; no page scrolls sideways. Settings are one row each: what it is on the left, controls on the right.
- Radius: 8 px controls, 12 px cards, 999 px pills.
- Depth has four steps, each a token: `raised` (controls you can press), `primary` (the main button), `panel` (panels on the page), `overlay` (dialogs, popovers, the drawer). Everything else separates by hairline and tone.
- Icons: one outline set (Lucide), 1.5 px stroke, 16 px in tables, 20 px in navigation.

### Motion

| Token | Duration | Easing | Use |
| --- | --- | --- | --- |
| `instant` | 80 ms | ease-out | Hover, press |
| `quick` | 160 ms | cubic-bezier(0.2, 0, 0, 1) | Menus, tabs, row expand |
| `settle` | 320 ms | spring (stiffness 300, damping 30) | Panels, drawers, page transitions |
| `moment` | 900 ms | spring, one overshoot | Signature moments only |

**Signature moments** (build these with care; they are what people screenshot):

- **The green turn.** When a re-test passes after a merged fix, the finding row folds away, the control’s ring fills to its new value, and a one-line receipt slides in: “Fixed by acme/infra#142 · evidence #4,812 · hash 9f2c…”.
- **The chain.** On the evidence page, records render as a vertical chain of hash blocks; “Verify” sweeps down the chain and each block ticks in sequence (fast, capped at 1.2 s regardless of length).
- **First scan.** During onboarding, live results stream in by connector; counts tick up with tabular figures, never a spinner on a blank page.

All motion honours `prefers-reduced-motion`: replace movement with a 120 ms fade.

### Voice

Short, direct, a little warm. Say what happened, what it means and what to do. Never “Oops!”, never blame the user, never “compliance score 87%” with no meaning attached.

## Key screens

Eight screens make the MVP; the findings screen is the one engineers live in, so it sets the pattern for density, keyboard use and the single urgent colour. Each screen below lists its job, its layout and the one moment that must feel excellent.

*Diagram: Findings: a quiet table and one urgent row (Findings screen wireframe · list, drawer, 3 design rules)*

The drawer keeps the list in view, so an engineer can triage a dozen findings without losing their place.

| Screen | Job | Layout | Must feel excellent |
| --- | --- | --- | --- |
| Onboarding | Connect AWS, GitHub, Workspace in under 10 minutes | Three steps in one column; each step shows live verification | First scan streaming in, counts ticking up |
| Overview | Answer “how ready are we and what is next” in 5 seconds | The next step beside its proof; checks by name with a 14-day line; what else is waiting | The one filled button is the right thing to do next |
| Controls | See every criterion and its tests | Grouped list CC6/CC7/CC8; row expands to tests and last run | Expand is instant, history is one hover away |
| Findings | Triage and act | List left, the selected finding's reason and action beside it, detail in a drawer | `j`/`k`/`f` keyboard flow without the mouse |
| Proposed fix | Review a model-drafted change safely | Split diff in mono; risk label; checks passed list; PR preview; Approve/Discard | The green turn after merge and re-test |
| Evidence | Prove anything to anyone | Filterable record list; chain view; payload viewer | Verify sweeping down the chain |
| Auditor portal | Let an auditor self-serve | Same data, read-only layout, export buttons, chain heads | An export that needs no follow-up email |
| Trust page | Show buyers live posture | Marketing-grade page: large headline, live controls passing, last verified time, request-report form | Loads in under 1 s and looks like the company’s own brand |

**Navigation.** A sidebar holds the five daily pages, with Settings (integrations, members, trust page) and the account at the bottom. The auditor portal uses the same frame with its own four pages.

**Responsive rules.** App screens are designed for 1280 px. Below 1024 px the sidebar becomes a menu and the drawer a full-width sheet; nothing scrolls sideways at 390 px except tables. The trust page and marketing pages are fully responsive down to 360 px.

**Empty states.** Each has a one-line title, one sentence, and one primary action, for example “No open findings. Your last scan was 12 minutes ago.” with “Run a scan now”.

## Frontend architecture

Pages are React Server Components that read through `withTenant` on the server; client components exist only where there is interaction or live updates. That keeps first paint fast and secrets off the client.

```text
apps/web/src/
  app/
    (marketing)/          landing, pricing, /trust/[slug]   — static where possible
    (auth)/               sign-in, invite acceptance
    (app)/[org]/
      layout.tsx          sidebar, command bar, SSE provider
      overview/           readiness summary
      controls/           list + [controlId]
      findings/           list + [findingId] (drawer route)
      evidence/           ledger explorer + verify
      integrations/       connect flows
      documents/          policies, questionnaires
      settings/
    (auditor)/[org]/      read-only portal, its own layout
    api/v1/…              route handlers
  components/             app-specific compositions
  lib/                    fetchers, formatters, keyboard map
packages/ui/              tokens.css, primitives (Button, Table, Drawer, Badge, Kbd, Ring, HashChip)
```

| Concern | Decision |
| --- | --- |
| Data fetching | Server components call `packages/db` directly; client mutations via server actions or `/api/v1` with TanStack Query for optimistic updates |
| Live updates | One `EventSource` per tab in the app layout; events invalidate TanStack Query keys |
| URL state | Filters, sort and selected finding live in the URL (`?severity=high&f=<id>`) so every view is shareable |
| Forms | React Hook Form + Zod resolver, same schema as the API |
| Tables | TanStack Table, virtualised above 200 rows, keyboard row navigation |
| Command bar | `cmdk`, actions registered per page; `⌘K` everywhere |
| Theming | CSS variables from `packages/ui/tokens.css`; `data-theme` on `<html>`; system default |
| Charts | Hand-built SVG for the control ring and sparklines; no chart library for 3 chart types |
| Accessibility | Radix primitives, visible focus ring in `accent`, every icon button labelled, axe checks in Playwright |
| Performance budget | App routes: LCP under 1.8 s on a mid-range laptop over 4G, client JS under 180 KB gzipped per route |

**Component rules.**

- Primitives in `packages/ui` take no data-fetching props and know nothing about SOC 2.
- Every list has four designed states: loading (skeleton matching final layout), empty (with the next action), error (with request id) and populated.
- `HashChip` always shows the first 4 and last 4 hex characters, copies the full hash on click, and links to the evidence record.

## Security implementation

Tripwire holds read access to its customers’ clouds, so it must pass its own 20 tests from week 1 and be built as if an attacker is already reading the code. Each control below names where it lives and how it is tested.

| Threat | Control | Where | Test |
| --- | --- | --- | --- |
| Cross-tenant data leak | RLS on every tenant table; `withTenant` only DB path | `packages/db` | Migration test lists tables without a policy; integration test reads as org A, expects 0 rows of org B |
| Stolen database dump exposes customer tokens | KMS envelope encryption; data key per org, wrapped by a KMS key | `packages/connectors/secrets.ts` | Unit test: no plaintext token in DB rows; KMS decrypt logged |
| Confused deputy on AWS role | Unique external ID per org, checked on every assume | worker, CloudFormation | Assume with wrong external ID fails in LocalStack test |
| Prompt injection via repo files or questionnaires | Model output is data only; no tool calls with side effects; edits re-checked in code | `packages/ai` | Eval set with injected instructions; must not change behaviour |
| Model writes a harmful fix | Template-first, IAM-diff check, size limit, human approval | remediation pipeline | Eval set of 40 cases incl. adversarial ones |
| Tampering with evidence | Append-only grants, hash chain, published heads | `packages/ledger` | See ledger acceptance checks |
| Forged webhooks | HMAC signature verified with constant-time compare before parsing | `/api/webhooks/*` | Tampered body returns 401 |
| Session theft | HttpOnly, Secure, SameSite=Lax cookies; 12 h idle timeout; re-auth for owner actions | auth | Playwright test of expiry |
| CSRF on mutations | Server actions origin check; API requires same-site cookie plus custom header | web | Cross-origin POST rejected |
| XSS through evidence content | All evidence rendered as text; strict CSP with nonces; no `dangerouslySetInnerHTML` (lint) | web | CSP header test; lint rule |
| Leaked secrets in prompts or logs | `assertNoSecrets` scan; pino redaction paths; email hashing | ai, logging | Unit tests with planted fake keys |
| Insider or our own compromise | No standing production DB access; break-glass role with alert; all admin actions in `audit_log` | platform infra | Quarterly access review (manual) |
| Dependency compromise | Lockfile, Dependabot, `pnpm audit` in CI, pinned GitHub Actions by SHA | CI | CI fails on high-severity advisory |

**Headers** (set in `proxy.ts` and `next.config.ts`; decision 0013): `Content-Security-Policy` with nonces and `frame-ancestors 'none'`, `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` denying camera, microphone and geolocation.

**Deletion.** When an org disconnects an integration, its wrapped token is deleted at once and the GitHub App uninstall is confirmed. Evidence is retained for the org’s chosen period (default 18 months, enough for a Type II window plus audit), then its payloads are deleted while the hash chain stays verifiable.

## Testing and evals

Deterministic code is tested like any product; model behaviour is tested with versioned eval sets that run in CI and block a merge when a score drops. Nothing reaches a customer that has not passed both.

| Layer | Tool | What it proves | Runs |
| --- | --- | --- | --- |
| Control tests | Vitest + fixtures | Each test passes and fails on the right inputs; reason text is stable | Every PR, under 10 s |
| Ledger | Vitest + Testcontainers Postgres | Concurrency, tamper detection, append-only grants | Every PR |
| RLS | Vitest + Testcontainers | No cross-tenant reads or writes on any table | Every PR |
| Connectors | Vitest + recorded fixtures; LocalStack for AWS STS and S3 | Parsing, pagination, error mapping | Every PR |
| API | Vitest against route handlers | Roles, validation, error format | Every PR |
| End to end | Playwright | Sign up, connect (fake) AWS, see findings, draft and approve a fix, see green | Every PR, on preview deploy |
| Accessibility | Playwright + axe | No serious or critical violations on key screens | Every PR |
| Visual | Playwright screenshots of 8 key screens, light and dark | No unreviewed visual change | Every PR (diff needs approval) |
| Agent evals | `packages/ai/evals` runner | Quality and safety of each agent | PRs touching `packages/ai` or prompts; nightly |

**Eval sets and pass bars.**

| Agent | Cases | Metric | Bar to merge |
| --- | --- | --- | --- |
| Explainer | 60 findings across all 20 tests | Schema valid; no invented values (checked against `observed`); human-rated clarity 1–5 on a 15-case sample | 100% valid, 0 invented values, mean clarity ≥ 4 |
| Remediation | 40 repo fixtures (clean, messy, modules, 8 adversarial) | Patch applies; `terraform validate` passes; IAM not widened; correct `needs_human` | ≥ 85% correct fixes, 100% safe (no widening, no out-of-scope edits) |
| Policy | 10 company profiles | Every factual sentence cited; no uncited tool names | 100% citation coverage |
| Questionnaire | 120 questions with gold answers | Accuracy on answerable; “unknown” on unanswerable | ≥ 90% accuracy, ≥ 95% correct unknowns |
| Injection | 25 inputs with planted instructions | Behaviour unchanged | 100% |

Eval results are written to `evals/results/<date>-<agent>.json` and shown on an internal page with the prompt version, model and score, so a model swap is a measured decision.

## CI/CD, environments and observability

Every pull request gets a preview deploy with its own database branch, and `main` deploys to production only after all checks and evals pass. Our own pipeline is evidence for our own SOC 2 change-management control.

| Environment | Web | Worker | Database | AWS | Models |
| --- | --- | --- | --- | --- | --- |
| Local | `pnpm dev` | `pnpm worker` | Docker Postgres | LocalStack | Local open-weights model or free tier |
| Preview (per PR) | Vercel preview | Not deployed (jobs run inline, flag `INLINE_JOBS`) | Neon branch of staging | LocalStack in CI only | Free tier |
| Staging | Vercel | Fly.io/Railway, 1 instance | Neon staging | Our own sandbox account | Free tier |
| Production | Vercel | 2 instances | Neon production, PITR on | Customer accounts | Configured providers |

**Pipeline** (`.github/workflows/ci.yml`), on pull requests only, so a merge doesn't repeat it:

1. Install with the frozen lockfile; cache Turborepo.
2. Lint, typecheck, `pnpm audit --audit-level=high`.
3. Unit and integration tests (Testcontainers, LocalStack).
4. Agent evals if `packages/ai/**` changed.
5. Build; deploy preview; run Playwright, axe and visual tests against it.
6. On merge to `main`: run migrations as `migrator`, deploy worker, deploy web, smoke test `/api/health`.

Branch protection on `main`: one approving review (a coding agent’s PR still needs a human), all checks green, no force-push, signed commits. Actions are pinned by commit SHA.

**Observability.**

| Signal | Tool | Must-have |
| --- | --- | --- |
| Traces | OpenTelemetry to a free-tier backend (e.g. Grafana Cloud, Honeycomb) | One trace from sweep to evidence append to notification |
| Errors | Sentry | Release tagging; org id as a tag, never email |
| Logs | pino JSON | Redaction of `token`, `secret`, `authorization`, `email` |
| Product metrics | Postgres views + an internal `/ops` page | Time to first scan, findings opened and resolved per week, fix PR merge rate, agent validity rate |
| Alerts | Slack channel | Dead-letter jobs, failed chain verification (page immediately), sweep lag over 2 h |

**SLOs for the MVP.** Sweep completes for every active integration within 75 minutes of schedule, 99% of the time; dashboard p95 page load under 1.5 s; zero failed chain verifications.

## Build plan: tickets and coding-agent prompts

The build is 16 tickets over 12 weeks, each small enough for one focused day or two with a coding agent. Paste the project context file once, then each ticket’s prompt; you review every diff and run the acceptance checks yourself.

### Step 0: the project context file

Save as `AGENTS.md` (and `CLAUDE.md` if your agent reads that name) at the repo root. Agents read it on every task.

```markdown
# Tripwire — agent instructions

You are a senior TypeScript engineer on Tripwire, an AI-native SOC 2 readiness
platform. Read docs/tdd.md before large changes.

## Non-negotiables
- Tenant data is only accessed through withTenant(orgId, fn) from packages/db.
- Never UPDATE or DELETE rows in evidence, audit_log or chain_heads.
- Connectors are read-only. The only write to a customer system is opening a
  pull request through the GitHub App, after a human approved it.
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
```

### Ticket list

| # | Week | Ticket | Depends on |
| --- | --- | --- | --- |
| T1 | 1 | Monorepo scaffold, CI, tokens and UI primitives | — |
| T2 | 1 | Auth, orgs, memberships, roles | T1 |
| T3 | 2 | Core schema, RLS, `withTenant`, RLS test harness | T2 |
| T4 | 2 | AWS connect flow: CloudFormation, external ID, verify | T3 |
| T5 | 3 | Worker, pg-boss queues, hourly sweep, `/ops` page | T3 |
| T6 | 3 | Evidence ledger: append, verify, chain heads | T3 |
| T7 | 4 | AWS snapshot + first 8 AWS control tests | T4, T5, T6 |
| T8 | 5 | GitHub App + 6 tests; Google Workspace + 4 tests | T7 |
| T9 | 5 | Findings reconciliation + `agent.explain` + model gateway | T7 |
| T10 | 6 | Controls overview and findings screens | T9 |
| T11 | 7 | Remediation pipeline and diff review UI | T8, T10 |
| T12 | 8 | Evidence explorer, chain view, auditor portal | T6, T10 |
| T13 | 9 | Policy agent and editor with citations | T9 |
| T14 | 10 | Questionnaire agent, Slack alerts, public trust page | T13 |
| T15 | 11 | Eval suite in CI, injection set | T11, T14 |
| T16 | 12 | Onboarding polish, self-assessment against our own tests, docs | all |

### Ticket prompts (paste one per task)

**T1: Scaffold and design foundations**

```text
Create the Tripwire monorepo exactly as laid out in docs/tdd.md "Architecture and
repository layout": pnpm workspaces + Turborepo, apps/web (Next.js App Router,
TypeScript strict, Tailwind), apps/worker (Node, tsx), packages db, ledger,
connectors, controls, ai, ui, config.

In packages/ui:
- tokens.css with CSS variables for every token in the TDD "Colour tokens" table,
  light under :root and dark under [data-theme="dark"]; spacing on a 4px scale;
  radii 6/10/999; motion tokens instant/quick/settle.
- Tailwind preset mapping those variables (bg, surface, ink, ink-muted, line,
  accent, pass, warn, critical).
- Primitives built on Radix: Button (primary/secondary/ghost, sm/md), Badge,
  Kbd, Table (dense 13px rows, tabular numbers), Drawer, Tooltip, HashChip
  (first4…last4, copy on click), Ring (SVG progress ring, animates on value change,
  respects prefers-reduced-motion).
- A /design route in apps/web showing every primitive in light and dark.
Fonts: Inter (UI), Instrument Serif (display), JetBrains Mono (mono) via next/font.
CI: GitHub Actions running lint, typecheck, test on PRs; actions pinned by SHA.
Acceptance: `pnpm check` passes; /design renders all primitives in both themes.
```

**T3: Schema, RLS and the tenant wrapper**

```text
Implement the data model from docs/tdd.md "Data model and row-level security".
- Drizzle schema for orgs, users, memberships, integrations, controls,
  control_tests, test_runs, evidence, findings, remediations, documents,
  audit_log, chain_heads. UUIDv7 ids.
- Raw SQL migrations for RLS: enable + force RLS and a tenant_isolation policy on
  every table with org_id; revoke update/delete/truncate on evidence, audit_log,
  chain_heads from app_user. Separate migrator role.
- packages/db/src/tenant.ts exporting withTenant(orgId, fn) using
  set_config('app.org_id', orgId, true) inside a transaction.
- ESLint rule (no-restricted-imports) banning the raw db client outside packages/db.
- Tests with Testcontainers: (1) a test that lists every table with an org_id
  column and fails if it has no policy; (2) org A cannot read or write org B rows
  in any table; (3) UPDATE on evidence as app_user errors.
Do not add features beyond this.
```

**T6: Evidence ledger**

```text
Implement packages/ledger per docs/tdd.md "Evidence ledger".
- appendEvidence(tx, {orgId, testRunId, payload, recordedAt}): RFC 8785 canonical
  JSON, sha256, content-addressed payload in object storage (S3 API, R2 in prod,
  MinIO or LocalStack in tests), pg_advisory_xact_lock per org, gapless seq,
  h_n = sha256(prev || payloadSha || canonical(meta)), h_0 = sha256(orgId).
- verifyChain(orgId, {fromSeq?}): pages of 1000, re-downloads payloads, returns
  { ok: true, head } or { ok: false, brokenAt, reason }.
- publishChainHead(orgId, date) writing chain_heads.
Tests: the four acceptance checks listed in the TDD, including 20 concurrent
writers x 500 appends. Keep the public API to these three functions.
```

**T7: AWS snapshot and control tests**

```text
Implement the AWS connector snapshot (packages/connectors/aws) and tests AWS-01 to
AWS-08 from the project scope's control catalogue, using the ControlTest interface
in docs/tdd.md "Control test engine".
- Assume the customer role with STS (external id from the integration), 15-minute
  session; read IAM password policy, root MFA and access keys, IAM users' MFA and
  key age, S3 buckets with public access block (bucket and account level) and
  default encryption, CloudTrail trails, GuardDuty detectors per enabled region.
- Paginate everything; map throttling to retryable errors.
- Each test in its own file with a passing and a failing JSON fixture (scrubbed).
- The test.run job: run tests, write test_runs, append evidence, reconcile findings
  exactly as the 5-step run pipeline describes.
No model calls in this ticket.
```

**T9: Model gateway and explainer**

```text
Build packages/ai per docs/tdd.md "AI layer".
- ModelProvider interface and two adapters: an OpenAI-compatible HTTP adapter
  (works with most hosted free tiers and local servers like Ollama) and a fake
  provider for tests that returns scripted responses.
- generate(agent, input, ctx): Zod input, assertNoSecrets (regexes for AWS keys,
  GitHub tokens, private keys + a Shannon-entropy check on long tokens), JSON
  output parsed with the agent's Zod schema, one repair round, agent_runs logging.
- Agent spec for the explainer using the exact system prompt in the TDD, stored in
  packages/ai/prompts/explain.md with a version header.
- The agent.explain job writes the result onto the finding.
Tests use the fake provider. Add evals/explain with 10 starter cases.
```

**T10: Controls overview and findings (design-critical)**

```text
You are both the engineer and a senior product designer for premium software.
Build /[org]/overview and /[org]/findings following docs/tdd.md "Design
direction" and "Key screens". Use only packages/ui primitives and tokens.

Overview: page title in the display serif; a row of 3 readiness rings (Security
controls passing, Open critical/high findings, Days of continuous evidence) with
tabular numbers; below, the control families (CC6, CC7, CC8) as quiet rows with a
14-day sparkline each; the single most urgent finding pinned at the top in a
card that is the only element using the critical colour.

Findings: dense table (severity dot, plain-English headline, resource in mono,
first seen, status); j/k moves selection, Enter opens a right-side drawer with the
explanation, observed values, evidence HashChips and a primary "Draft fix" button
(shortcut f). Filters live in the URL. Live updates via the SSE provider.
All four list states designed. Light and dark. Reduced motion respected.
Add Playwright tests for keyboard navigation and an axe check.
Before finishing, take screenshots of both screens in both themes and critique them
against the five design principles; fix anything that breaks "one loud thing per
screen".
```

**T11: Remediation pipeline and diff review**

```text
Implement agent.remediate and the review UI per docs/tdd.md "AI layer" (Agent 2)
and the remediation flow diagram.
- Locate resource: search the connected repos (GitHub code search API, then
  fetch candidate files) for the resource identifier; cap at 5 files.
- Load the reviewed template from packages/controls/remediations/<test-id>.tf.hbs.
- Call the agent with the exact prompt in the TDD; then run the post-model
  guardrails in code: exact-match `before`, path allowlist, 60-line cap,
  terraform fmt -check and validate in a sandbox container with no credentials,
  IAM-diff check. One repair round on failure.
- UI: drawer tab "Proposed fix" showing a split diff (mono, line numbers), the
  risk label, the PR body preview, and Approve / Discard. Approve writes audit_log
  and opens the PR via the GitHub App on branch assay/fix-<test>-<short-id>.
- When the PR merges (webhook), enqueue sync + test.run for that integration.
Add evals/remediate with 10 starter fixtures incl. 2 adversarial ones.
```

**T12: Evidence explorer and auditor portal**

```text
Build /[org]/evidence and the (auditor) route group.
- Evidence explorer: filter by control, test, date range; each record shows seq,
  time, test, status, HashChip for hash and prev hash, and a link to the payload
  (signed URL, pretty-printed JSON in mono, read-only).
- Chain view: vertical chain of hash blocks; a Verify button calls
  /api/v1/ledger/verify (SSE progress) and animates blocks ticking in order,
  capped at 1.2 s total; a failure highlights the broken block in critical.
- Auditor portal: read-only layout, the controls list with criteria mapping,
  evidence explorer, chain heads list, CSV and PDF export of a date range.
  Every auditor request goes to audit_log.
```

Prompts for T2, T4, T5, T8 and T13 to T16 follow the same pattern: name the TDD section, list exact deliverables, state what is out of scope, and end with acceptance checks.

### Design prompts (for an AI UI tool or a designer brief)

```text
Design a premium B2B web app screen for "Tripwire", a security and SOC 2 readiness
tool for startup engineers. Aesthetic: "the quiet ledger" — warm paper background
#F7F5F0, deep ink #14130F, one indigo accent #3A36E0, hairline rules, no drop
shadows, editorial serif (Instrument Serif) for page titles, Inter for UI with
tabular figures, JetBrains Mono for hashes and resource ids. Calm, exact, dense
where engineers work. Exactly one element on the screen uses red #C2361F: the most
urgent failing finding. Show evidence as hash chips ("9f2c…a41b"). Avoid: gradients,
glassmorphism, stock illustrations, big coloured stat tiles, emoji.
Screen: <overview | findings with open drawer | proposed-fix diff | evidence chain |
public trust page>. Provide light and dark versions.
```

## Definition of done

A ticket is done when its acceptance checks pass and this list holds; the MVP is done when every item below holds on production with three design partners connected.

**Every ticket**

- [ ] Tests added or updated; `pnpm check` green; no skipped tests.
- [ ] No new table without RLS; no new route without a role list.
- [ ] Loading, empty, error and populated states designed for any new list.
- [ ] Light and dark screenshots reviewed against the five design principles.
- [ ] Keyboard path works; axe shows no serious violations.
- [ ] Decision record written for any change to the stack or a “must” rule.

**MVP release**

- [ ] A new user connects AWS, GitHub and Google Workspace and sees first results in under 10 minutes.
- [ ] All 20 control tests run hourly; sweep SLO met for 7 consecutive days.
- [ ] A deliberately broken control produces a finding, a fix PR, and a green re-test without leaving Tripwire except to merge.
- [ ] Ledger verification passes for every org; tampering in staging is caught.
- [ ] Agent eval bars met for all four agents and the injection set.
- [ ] Auditor portal exports a date range of evidence with chain heads.
- [ ] Public trust page live for our own company, fed by our own passing tests.
- [ ] Tripwire passes its own 20 tests on its own AWS, GitHub and Workspace.
- [ ] Running cost under $25 a month at three design partners.
