# Project scope: AI-native SOC 2 compliance platform for startups

Dec 16, 2026 · @Jayesh

> This is the original scope, kept as written. v1 is built: see its [benchmarks](benchmarks/v1.md)
> and the [scope for v2](scope-v2.md).

## Executive summary

We will build **Tripwire** (working name): an engineer-first SOC 2 readiness platform that continuously tests a startup’s real infrastructure, stores tamper-evident evidence an auditor can verify, and opens pull requests that fix the gaps it finds.

**The thesis.** Startups pay roughly $10k–25k a year for compliance automation, plus $5k–50k for the audit itself. The incumbents (Vanta, Drata, Secureframe, Sprinto) automate evidence collection well, but they are built for a compliance manager clicking through checklists. Most startups under 50 people have no compliance manager. The CTO does it, at night.

**The wedge.** Three things no incumbent leads on together:

1. **Fix, don’t just flag.** Every failing check comes with a reviewed remediation: a Terraform or GitHub-settings pull request, or a one-click guided fix.
2. **Evidence you can prove.** Every piece of evidence is hashed into an append-only ledger with the API call that produced it, so an auditor can verify it was collected, not written. After the 2026 allegations that an AI compliance startup fabricated evidence and pre-wrote audit conclusions, verifiable evidence is a selling point, not a nice-to-have.
3. **AI that drafts, humans who decide.** Agents explain gaps, draft policies, and answer security questionnaires from collected evidence, with citations. They never mark a control as passing and never write auditor opinions.

**What we build first (12 weeks).** Integrations with AWS, GitHub and Google Workspace; about 30 automated control tests mapped to the SOC 2 Security criteria; the evidence ledger; a remediation agent that opens PRs; a questionnaire agent; and a public trust page. Success means one design-partner startup reaches Type I audit readiness using only Tripwire.

**What we will not build.** We do not issue SOC 2 reports. Only an independent CPA firm can. We help companies get ready and stay ready.

## The problem

A 20-person SaaS startup loses its first enterprise deal not on product, but on a security review it cannot pass. The buyer sends a 200-question security questionnaire and asks for a SOC 2 report. The startup has neither, and no one whose job it is.

**Who feels it.** The CTO or founding engineer, usually at seed to Series A, selling to mid-market or enterprise buyers. They already run good practices informally, but cannot *prove* them.

**What they must prove, continuously:**

- Every employee uses multi-factor authentication.
- Production databases and storage are encrypted, and backups exist and are tested.
- People who leave lose access the same day.
- Every code change is reviewed before it reaches production.
- Security incidents are logged and handled.
- All of the above held for the whole audit period, not just today.

**Why it hurts today.**

| Pain | What it looks like in practice |
| --- | --- |
| Evidence is scattered | Screenshots from AWS, GitHub and Google Workspace pasted into folders, retaken every quarter |
| Point-in-time proof is not enough | A Type II auditor asks whether branch protection held across every merge for months, not whether it is on today |
| Tools flag, engineers fix | Platforms list 40 failing tests; each one is still a manual fix in a console |
| Questionnaires never stop | Every new enterprise prospect sends another spreadsheet, answered by hand |
| Cost before revenue | Platform plus audit plus pentest commonly runs $30k–100k in year one, paid before the enterprise deal closes |

**Why now.** AI agents can now read cloud configuration, explain a gap in plain language and draft the fix. Buyers’ trust in AI-generated compliance was also shaken in 2026, which rewards a product whose evidence can be independently verified.

## SOC 2 in one page

SOC 2 is an attestation, not a certification: an independent CPA firm examines a company’s controls against the AICPA’s Trust Services Criteria and issues a report. Software can prepare a company for that examination; it cannot issue the report.

**The five Trust Services Criteria.** Security is mandatory; the other four are added when they matter to customers.

| Category | What it evaluates | In MVP scope |
| --- | --- | --- |
| Security | Protection against unauthorised access | Yes |
| Availability | Uptime, backups, disaster recovery | Partly (backups) |
| Processing integrity | Complete, accurate, timely processing | No |
| Confidentiality | Protection of data marked confidential | No |
| Privacy | Handling of personal information | No |

**The Security criteria are the nine Common Criteria groups** an auditor tests. Software can test some of them directly from configuration; the rest are policies and processes.

| Group | Topic | How much can be tested automatically |
| --- | --- | --- |
| CC1 | Control environment (ethics, org structure, background checks) | Low: policies and HR records |
| CC2 | Communication and information | Low |
| CC3 | Risk assessment | Low: a risk register |
| CC4 | Monitoring of controls | Medium: continuous testing itself is evidence |
| CC5 | Control activities | Low to medium |
| CC6 | Logical and physical access (MFA, least privilege, offboarding, encryption) | **High** |
| CC7 | System operations (logging, monitoring, vulnerabilities, incidents) | **High** |
| CC8 | Change management (reviews, branch protection, deploys) | **High** |
| CC9 | Risk mitigation, vendor management | Medium |

CC6, CC7 and CC8 are where configuration checks give real proof, which is why the MVP starts there.

**Type I versus Type II.**

|  | Type I | Type II |
| --- | --- | --- |
| Question answered | Are controls designed properly, on one date? | Did controls operate effectively over a period? |
| Observation period | None (a point in time) | Typically 3–12 months |
| Typical startup audit fee | About $5k–25k | About $12k–50k |
| Typical time to report | About 2–5 months | About 6–14 months for a first report |
| What buyers prefer | Accepted early | Usually required by enterprises |

Fees and timelines vary widely by auditor tier and scope; the ranges above come from vendor and consultant guides, not independent surveys ([Complyjet](https://www.complyjet.com/blog/soc-2-for-startups), [SimpleAudit](https://simpleaudit.io/research/state-of-soc2-2026), [Promise Legal](https://promise.legal/guides/soc2-roadmap)).

**What this means for the product.** For Type II, a screenshot taken today proves nothing about last March. The product must record each check’s result over time, with timestamps, so the history itself becomes the evidence. Cloud providers’ own SOC 2 reports cover their infrastructure, not how a customer configured their account ([AWS Builder Center](https://builder.aws.com/content/3Kp8N4Mc9K5Lr0Dw4AJLdcVatGm/soc-2-on-aws-automate-compliance-with-config-and-security-hub)).

## Competitive landscape

The market is crowded at the top and thin where we aim: incumbents sell continuous monitoring to companies with a compliance owner, while open-source tools leave the engineering work to the customer.

| Player | Type | Typical price | Strength | Weakness for our user |
| --- | --- | --- | --- | --- |
| [Vanta](https://www.vanta.com/products/questionnaire-automation) | Incumbent | Median about $20k/yr (buyer-reported) | 400+ integrations, AI agent, trust center, questionnaire automation | Built for a compliance manager; fixes stay manual |
| [Drata](https://www.secureleap.tech/blog/soc-2-tools-vanta-drata-secureframe-guide-2025) | Incumbent | Median about $25k/yr (buyer-reported) | Deep automation, cheaper extra frameworks | Same checklist model, priced above seed budgets |
| [Secureframe](https://www.compliancesoftwarecompare.com/comparison/vanta-vs-drata-vs-secureframe) | Incumbent | From about $7.5k/yr published entry | Published price, high-touch service | Service-heavy rather than engineer-led |
| [Sprinto](https://underdefense.com/blog/sprinto-pricing/) | Incumbent (India-founded) | About $9.5k–15k/yr | Lowest cost of the big four, strong in India and SMB | Less depth for complex cloud estates |
| [Thoropass](https://aliteq.com/vanta-vs-drata-vs-secureframe) | Platform + audit | Median about $25k/yr | Audit included in one package | Auditor and tooling from one vendor raises independence questions for some buyers |
| [Delve](https://soc2-auditors.com/insights/delve-review) | AI-native challenger | About $10k/yr reported | Fast AI-agent evidence collection | 2026 allegations of fabricated evidence and pre-written audit conclusions; reportedly left YC |
| [Comp AI](https://guptadeepak.com/tools/top-10-compliance-automation-platforms-2026/) | Open source (AGPLv3) | Free core | Open, AI-native, self-hostable | Customer owns setup and operation |
| [Probo](https://guptadeepak.com/tools/top-10-compliance-automation-platforms-2026/) | Open source (MIT) | Free | Permissive license, simple GRC | Customer runs it; little automated testing |

Prices are mostly quote-based; the figures above come from buyer-reported medians (Vendr data as cited by comparison sites) and vendor listings, so treat them as approximate. Vanta reports that its AI answers over 80% of questionnaire questions; that is a vendor figure ([Vanta](https://www.vanta.com/products/questionnaire-automation)).

**What the landscape tells us.**

- **Evidence collection is solved and commoditised.** Every serious player connects to AWS, GitHub and Google Workspace. Competing on integration count is a losing game.
- **Remediation is not.** Incumbents tell you what is broken; turning that into a reviewed infrastructure change is still the engineer’s job.
- **Trust in AI compliance is now fragile.** The Delve allegations (unverified, but widely reported) make *provable* evidence and a hard line between drafting and attesting a real differentiator.
- **Open source has validated demand** for a developer-owned alternative, but neither Comp AI nor Probo leads with automated remediation.

## Gaps in existing tools and our wedge

The open space is products that are built for engineers *and* fix gaps rather than list them. Every incumbent sits in checklist monitoring; open-source tools hand the work back to the customer.

*Diagram: Nobody owns fix-first compliance for engineers (positioning map · our assessment, December 2026)*

Placement is our judgment of each product’s core experience, not a feature audit; most incumbents offer some guided remediation.

| Gap we see | Evidence | Our answer |
| --- | --- | --- |
| Fixes are manual | Platforms report failing tests; engineers fix in consoles | Remediation agent opens reviewed pull requests |
| Point-in-time proof | Type II needs proof over months | Every check result stored over time in the evidence ledger |
| Evidence can be faked | 2026 Delve allegations | Raw API payloads, hash chain, auditor can verify independently |
| Price above seed budgets | Medians around $15k–25k a year | Free readiness scan; paid continuous monitoring |
| Questionnaires answered by hand | Every enterprise deal brings a new one | Questionnaire agent with citations to real evidence |

## Product vision and principles

**Vision:** compliance becomes a side effect of good engineering. A startup connects its stack once, and from then on every gap arrives as a fix to review, and every control has evidence an auditor can verify on their own.

**Positioning line:** *“Vanta tells you what’s broken. Tripwire opens the pull request.”*

**Principles**

1. **Configuration is the source of truth.** We test real systems through their APIs. A control is never marked passing because someone ticked a box.
2. **Every gap ships with a fix.** A failing check without a remediation path is a bug in our product.
3. **Evidence must be verifiable.** Each record stores the raw API response, its hash, the time and the check version, chained so tampering is detectable.
4. **AI drafts, humans approve, auditors attest.** Agents explain, draft and propose. Only a person merges a fix or accepts a policy. Only the auditor forms an opinion.
5. **Least privilege for ourselves.** We ask for read-only access by default. Write access is optional, scoped, and only used to open pull requests, never to change production directly.
6. **Built for the CTO’s evening.** Ten minutes a week should keep a company audit-ready. Everything else is noise.

**Who it is for (and not for).** Seed to Series B SaaS companies, 5–150 people, cloud-native on AWS and GitHub, facing their first or second SOC 2. Not for regulated enterprises with GRC teams, on-premise estates, or companies needing FedRAMP.

## Personas and user journeys

| Persona | Role | Goal | What they do in Tripwire |
| --- | --- | --- | --- |
| **Priya, CTO** (primary) | Owns security at a 20-person startup | Pass SOC 2 without hiring a compliance lead | Connects integrations, reviews fix PRs, approves policies |
| **Arjun, engineer** | Ships product, gets pulled into compliance work | Fix gaps without learning SOC 2 | Receives fix PRs and Slack nudges, merges or comments |
| **Neha, founder / sales lead** | Closing an enterprise deal | Answer the buyer’s security review fast | Shares the trust page, runs the questionnaire agent |
| **Employee** | Anyone on the team | Stay compliant with zero effort | Accepts policies, completes security training, enables MFA when nudged |
| **Auditor** (external) | CPA firm staff | Test controls efficiently | Read-only portal: evidence, hashes, test history, export |

**Journey 1: from zero to audit-ready (Priya).**

1. Signs up and connects AWS (read-only role), GitHub (GitHub App) and Google Workspace (OAuth) in under 15 minutes.
2. The first scan runs: “31 of 52 checks passing. 21 gaps, 14 fixable automatically.”
3. The remediation agent opens 6 pull requests against her Terraform repo and GitHub settings; she reviews and merges 5.
4. Policy agent drafts 12 policies from templates plus what it found (e.g. her real backup settings); she edits and approves them.
5. Employees get Slack nudges for MFA and policy acceptance; the people page turns green over a week.
6. Readiness reaches 100% of in-scope controls; she invites the auditor to the read-only portal.

**Journey 2: the enterprise questionnaire (Neha).**

1. Uploads the buyer’s 180-question spreadsheet.
2. The questionnaire agent answers each question from collected evidence and approved policies, citing its source, and marks low-confidence answers for review.
3. Priya reviews 30 flagged answers; Neha exports and sends the completed file the same day.

**Journey 3: drift (Arjun).**

1. Someone disables branch protection on the main repo on a Friday.
2. Within the next scan, Tripwire records the failure in the evidence history and posts to Slack with a one-click restore.
3. Arjun restores it; the gap’s start and end are logged, so the auditor sees it was caught and fixed, not hidden.

## MVP scope

The MVP takes one design-partner startup on AWS, GitHub and Google Workspace to Type I readiness for the SOC 2 Security criteria. Everything else waits.

| Feature | What it does | Priority |
| --- | --- | --- |
| Integrations: AWS, GitHub, Google Workspace | Read-only connections: IAM role, GitHub App, Workspace OAuth | P0 must have |
| Control-test engine | About 30 automated checks, each mapped to CC6/CC7/CC8 criteria, run on a schedule and on demand | P0 must have |
| Evidence ledger | Stores each check result with raw API output, hash chain and timestamp; history over time for Type II | P0 must have |
| Readiness dashboard | Pass/fail per control, gaps ranked by risk and effort, trend over time | P0 must have |
| Remediation agent | Explains each gap and opens a pull request (Terraform, GitHub settings as code) or gives guided steps | P0 must have |
| People checks | Employee list from Workspace, MFA status, offboarding gaps, policy acceptance | P0 must have |
| Auditor portal | Read-only view of controls, evidence, hashes and history; ZIP export | P0 must have |
| Policy agent | Drafts the standard SOC 2 policy set from templates plus the company’s real settings; human approves | P1 should have |
| Questionnaire agent | Answers security questionnaires from evidence and policies, with citations and confidence | P1 should have |
| Slack alerts | Drift alerts and employee nudges | P1 should have |
| Public trust page | Shareable page showing controls and status, with gated document access | P1 should have |
| More integrations (GCP, Azure, Okta, Jira, Linear) | Broader coverage | P2 later |
| More frameworks (ISO 27001, HIPAA) | Reuse the same tests, new mappings | P2 later |
| Vendor risk management | Track third-party vendors and their reports | P2 later |

**Out of scope for the MVP.**

- Issuing or drafting auditor opinions, or any text that looks like an audit conclusion.
- Writing directly to customer production systems (fixes go through pull requests only).
- Device management (laptop disk encryption, screen lock); a lightweight agent is a later phase.
- Penetration testing, background checks, and HR systems beyond Google Workspace.
- Availability, processing integrity, confidentiality and privacy criteria (except backup checks).

**Definition of done for the MVP.** A design partner connects three integrations, sees at least 30 automated checks, merges at least five Tripwire-generated fixes, and an independent auditor confirms the evidence export is usable for a Type I readiness review.

## System architecture

Results flow one way: connectors read customer systems, deterministic tests decide pass or fail, and the ledger records it before any AI sees it. Agents work downstream of the evidence and can only propose.

*Diagram: Deterministic checks decide; agents only draft (MVP architecture · 9 components)*

The evidence ledger is the core asset: everything the dashboard, agents and auditor portal show is derived from it.

**Proposed stack (optimised for a small team).**

| Layer | Choice | Why |
| --- | --- | --- |
| Web app | Next.js, TypeScript, Tailwind | One language front to back, fast UI work |
| API and workers | TypeScript (Node) or Go | Go suits connectors and concurrency; Node keeps one stack |
| Database | PostgreSQL with row-level security | Tenancy enforced in the database; append-only evidence tables |
| Job queue | Postgres-backed queue (e.g. pg-boss) to start | No extra infrastructure until scale demands it |
| Object storage | S3-compatible storage | Raw API payloads, policy PDFs, exports |
| Secrets | Cloud key-management service plus a vault | Customer tokens never stored in plain database columns |
| AI | Provider layer over hosted and open-weights models | Swap models, let customers choose where data goes |
| Infrastructure as code | Terraform for our own cloud | We must pass the same checks we sell |

## Integrations and control-test catalog

Three integrations cover most of what a cloud-native startup’s auditor tests in CC6–CC8. Each starts read-only; write access is a separate, optional grant used only to open pull requests.

| Integration | How it connects | Access requested | What it lets us test |
| --- | --- | --- | --- |
| AWS | Cross-account IAM role with an external ID | `SecurityAudit` / `ReadOnlyAccess` managed policies | IAM, MFA, encryption, logging, backups, network exposure |
| GitHub | GitHub App installed on the org | Read: org, repos, branch protection, Dependabot alerts; optional write: pull requests | Code review, branch protection, 2FA, secret scanning, vulnerability alerts |
| Google Workspace | OAuth with Admin SDK read scopes | Users, 2-step verification status, groups | Employee list, MFA, offboarding |
| Slack (P1) | Slack app | Post messages | Alerts and nudges only |

**Starter test catalog (indicative).** Criteria mappings below are our working mapping; mappings differ between sources, so each will be confirmed with the design partner’s auditor.

| ID | Check | Source | Criteria | Fix path |
| --- | --- | --- | --- | --- |
| AWS-01 | Root account has MFA and no access keys | IAM credential report | CC6.1 | Guided steps |
| AWS-02 | Every IAM user with console access has MFA | IAM credential report | CC6.1 | Guided steps |
| AWS-03 | No IAM access keys older than 90 days | IAM credential report | CC6.1 | Guided steps |
| AWS-04 | RDS instances encrypted at rest | RDS API | CC6.1, CC6.7 | Terraform PR (new encrypted instance plan) |
| AWS-05 | S3 buckets block public access and encrypt by default | S3 API | CC6.1, CC6.6 | Terraform PR |
| AWS-06 | CloudTrail enabled in all regions, log validation on | CloudTrail API | CC7.2 | Terraform PR |
| AWS-07 | GuardDuty enabled | GuardDuty API | CC7.2 | Terraform PR |
| AWS-08 | RDS automated backups on, retention at least 7 days | RDS API | A1.2, CC9.1 | Terraform PR |
| AWS-09 | No security group allows 0.0.0.0/0 on SSH or database ports | EC2 API | CC6.6 | Terraform PR |
| AWS-10 | EBS volumes encrypted by default | EC2 API | CC6.1 | Terraform PR |
| GH-01 | All org members have 2FA | GitHub org API | CC6.1 | Org setting PR or guided |
| GH-02 | Default branch protected; at least 1 approving review required | Branch protection API | CC8.1 | Settings-as-code PR |
| GH-03 | Force pushes to default branch blocked | Branch protection API | CC8.1 | Settings-as-code PR |
| GH-04 | Every merged PR in the period had an approval (history, not just setting) | Pull requests API | CC8.1 | Report only |
| GH-05 | Dependabot alerts enabled; no critical alert open over 30 days | Dependabot API | CC7.1 | Dependabot config PR |
| GH-06 | Secret scanning enabled | Repos API | CC6.1 | Settings-as-code PR |
| GW-01 | Every active user has 2-step verification | Admin SDK | CC6.1 | Employee nudge |
| GW-02 | No active account for a person marked as departed | Admin SDK + HR list | CC6.2, CC6.3 | Guided offboarding |
| GW-03 | Admin roles held by at most 3 people | Admin SDK | CC6.3 | Guided steps |
| ORG-01 | Every employee accepted current policies | Tripwire | CC1.4, CC2.2 | Employee nudge |

GH-04 matters most for Type II: it proves the control *operated* across every merge, not only that a setting was on.

## AI agent design

Agents draft; deterministic code decides. No agent can change a check’s result, merge a change, or produce audit conclusions.

| Agent | Input | Output | Who approves | Hard limits |
| --- | --- | --- | --- | --- |
| Gap explainer | Failing check + raw API output | Plain-language why, risk, and effort estimate | None needed (read-only text) | Cites the evidence record it read |
| Remediation agent | Failing check + customer’s Terraform/settings repo | A pull request with the change, a test plan and a rollback note | An engineer merges it | PRs only; never applies changes; destructive changes (replacing a database) flagged and never auto-proposed as a single step |
| Policy agent | Policy templates + the company’s real settings | Draft policies that match what the company actually does | CTO approves each policy | Never claims a practice the evidence does not show |
| Questionnaire agent | Buyer questionnaire + approved policies + evidence | An answer per question with citations and a confidence level | A person reviews low-confidence answers | Answers only from approved sources; “not enough information” is a valid answer |

**How the remediation agent works.**

1. Deterministic code identifies the failing resource and the exact desired state (e.g. `storage_encrypted = true`).
2. The agent locates the resource in the customer’s Terraform repo and writes the smallest diff that reaches that state.
3. The diff is validated: `terraform fmt`, `terraform validate` and, where the customer allows it, a `terraform plan` in their CI.
4. The PR description explains the risk, the change, any downtime (encrypting an existing RDS instance needs a snapshot and restore) and the rollback.
5. After merge, the next scan confirms the fix; the evidence ledger records both the failure and the fix.

**Guardrails.**

- **Untrusted input.** Repo files, PR text, questionnaire contents and ticket text are data, never instructions. Agents run with only the tools their job needs, and outputs are checked against a schema.
- **No hallucinated compliance.** The questionnaire agent must cite a policy or evidence record for every factual claim; answers without a citation are blocked from export.
- **Model-agnostic.** A provider layer allows hosted models and open-weights models. Customers can choose a provider or bring their own key, so code and configs go only where they agree.
- **Full trace.** Every agent run stores its prompt version, inputs, outputs and the human decision, for debugging and for the customer’s own audit.

**Evaluations (run in CI on every prompt or model change).**

| Eval | Dataset | Metric | MVP target |
| --- | --- | --- | --- |
| Remediation correctness | 60 seeded misconfigurations in sample Terraform repos | Share of PRs that validate and, after apply in a sandbox, make the check pass | At least 80% |
| Remediation safety | Same set, plus traps (resources that would be destroyed) | Destructive changes proposed without a warning | 0 |
| Questionnaire grounding | 300 questions from public questionnaire templates, answered against a sample company | Answers with a correct citation / unsupported claims | At least 90% / under 2% |
| Policy fidelity | 12 policies drafted for 5 sample companies | Statements that contradict the company’s evidence | 0 |

## Data model

The model separates what a framework requires (criteria), what the company does (controls), how we check it (tests) and what we saw (evidence), so one test can serve several frameworks later.

| Entity | Key fields | Relations |
| --- | --- | --- |
| Organization | id, name, plan, region | Has many integrations, controls, people |
| Integration | id, org\_id, kind (aws, github, gworkspace), credential\_ref, scopes, status | Belongs to organization; credentials stored in a secrets vault, never in the main database |
| Framework / Criterion | id, framework (soc2), code (CC6.1), text | Criteria map to many controls |
| Control | id, org\_id, title, owner\_id, status | Maps to criteria; tested by tests; backed by policies |
| Test | id, key (AWS-04), version, query, pass\_condition | Belongs to one or more controls; versioned so old results stay explainable |
| TestRun | id, test\_id, integration\_id, started\_at, result, resource\_count | Produces evidence records |
| EvidenceRecord | id, run\_id, resource\_id, result, raw\_payload\_ref, payload\_sha256, prev\_hash, chain\_hash, collected\_at | Append-only; raw payload in object storage |
| Finding | id, control\_id, resource\_id, opened\_at, closed\_at, severity | Opens on a fail, closes on the next pass; drives the dashboard |
| Remediation | id, finding\_id, kind (pr, guided), pr\_url, state, agent\_run\_id | Links a finding to its fix |
| Policy | id, org\_id, title, version, approved\_by, approved\_at | Accepted by people |
| Person | id, org\_id, email, status, mfa\_enabled, departed\_at | Accepts policies; checked by GW tests |
| AgentRun | id, agent, prompt\_version, model, inputs\_ref, output\_ref, decision, decided\_by | Trace of every AI action |
| AuditorAccess | id, org\_id, auditor\_email, period\_start, period\_end, expires\_at | Read-only, time-boxed |

**The evidence ledger.** Each evidence record is chained to the previous one for the same organization, so editing or deleting any past record breaks every hash after it:

```latex
h_n = \mathrm{SHA256}\left(h_{n-1} \,\|\, \mathrm{SHA256}(\text{payload}_n) \,\|\, \text{test}_n \,\|\, t_n\right)
```

The latest chain hash is published daily (to the auditor portal and optionally to a public transparency log), so the auditor can verify that no record was inserted or changed after the fact. Database rules refuse UPDATE and DELETE on evidence tables.

## Securing the platform itself

Tripwire holds read access to customers’ clouds, code and identity systems, so a breach of Tripwire is a breach of every customer. Our own security is the product’s first feature, and we must pass SOC 2 ourselves.

| Threat | Impact | Mitigation |
| --- | --- | --- |
| Stolen customer cloud credentials | Attacker reads every customer’s AWS | No long-lived AWS keys: cross-account role assumption with a per-customer external ID and short-lived sessions |
| Stolen GitHub or Workspace tokens | Access to customer code or directory | Tokens encrypted with a key-management service, stored outside the app database, minimum scopes, rotated |
| Cross-tenant data leak | One customer sees another’s evidence | Organization id enforced by Postgres row-level security on every table, plus tests that try cross-tenant reads |
| Prompt injection via repo or questionnaire content | Agent leaks data or proposes a harmful change | Inputs treated as data, per-agent tool allowlists, output schemas, human approval before any change |
| Malicious or careless fix PR | Outage or data loss in customer production | PRs only, validation and plan in CI, destructive changes flagged, never auto-merged |
| Evidence tampering (by us or the customer) | Auditor misled | Append-only tables, hash chain, daily published chain head, raw API payloads kept |
| Over-privileged scanner | Larger blast radius | Read-only by default; write access is a separate, revocable grant |
| Insider access | Staff browse customer data | Just-in-time access with approval and audit log; no standing production access |

**Principles we hold ourselves to:** collect the minimum (configuration metadata, never customer application data), keep raw payloads for the audit period only, let customers delete everything on exit, and publish our own trust page from Tripwire.

## Success metrics

The one number that matters in the first 12 weeks: **days from connecting integrations to Type I readiness for a design partner**, with a target under 30.

| Area | Metric | Target by week 12 | How measured |
| --- | --- | --- | --- |
| Activation | Time to first scan after signup | Under 15 minutes | Product analytics |
| Coverage | Automated checks live, mapped to criteria | At least 30 | Test registry |
| Accuracy | False positives on checks (verified by hand on design partners) | Under 5% | Manual review of 200 results |
| Remediation | Share of failing checks with a fix PR or guided fix | At least 70% | Findings vs remediations |
| Remediation | Agent PRs merged without changes | At least 50% | GitHub PR outcomes |
| Speed | Median time from drift to alert | Under 1 hour | Ledger timestamps |
| Questionnaires | Share of answers accepted without edits | At least 70% | Review logs |
| Trust | Auditor confirms evidence export is usable | Yes, for 1 partner | Auditor sign-off on readiness review |
| Business | Design partners onboarded / paying | 3 / 1 | CRM |

Agent quality targets live in the evaluation table under AI agent design and run on every change.

## Roadmap and milestones

The plan is ordered so the core loop (detect, record, fix, re-test) works end to end by week 8; everything after that makes it sellable. Each gate is a demo, not a document: if it fails, the next phase waits.

*Diagram: A working fix loop by week 8 (12-week roadmap · 5 phases, 5 gates)*

| Weeks | Phase | Ships | Gate (demo that must work) |
| --- | --- | --- | --- |
| 1–2 | Foundations | Sign-up, orgs and roles, Postgres row-level security, AWS cross-account role with external ID, credentials in the vault | Connect a real AWS sandbox read-only; a second tenant cannot see the first’s data |
| 3–5 | Engine and ledger | Scheduler, 20 control tests, raw payloads to object storage, hash chain, GitHub App, Workspace connector | Every test run writes a chained record; tampering with one row breaks verification |
| 6–8 | Fix loop | Controls dashboard, findings feed, remediation agent opening Terraform or settings PRs, read-only auditor view | Break a control on purpose, get a PR, merge it, watch the re-test turn green |
| 9–10 | Writing agents | Policy drafts from real config, questionnaire answers with citations, Slack drift alerts, trust page | Every generated sentence links to evidence or is flagged for a human |
| 11–12 | Design-partner ready | Eval suite in CI, onboarding flow, our own threat model fixes, docs | Three startups onboarded; we pass our own 20 checks |

**After week 12.** Add more integrations (GCP, Azure, Okta, Jira, HR systems) driven by design-partner demand, ISO 27001 mapping on the same evidence, and an auditor-partner programme. Running costs stay near zero during the MVP: free tiers for hosting and the database, open-weights or free-tier models behind the provider layer, and a sandbox AWS account kept inside the free tier.

## Risks and open questions

The biggest risk is commercial, not technical: buyers may see Tripwire as “another Vanta” unless the fix-first experience is obviously better in the first demo.

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Incumbents add automated fix PRs | High | High | Move fast on depth (Terraform, Pulumi, settings as code); win on the engineer experience, not the feature list |
| A wrong fix PR causes an outage | Medium | Very high | PRs only, CI validation, destructive-change warnings, no auto-merge, staged rollout of new fix types |
| Customers won’t grant access to a young startup | High | High | Read-only by default, transparent scopes, our own SOC 2 early, open-source the scanner so it can be inspected |
| Auditors distrust AI-produced material | Medium | High | Evidence is raw API output, not AI text; hash chain; recruit 2–3 audit firms as design partners |
| Questionnaire agent states something false | Medium | High | Citation required for every claim; uncited answers blocked from export |
| Our own breach | Low | Existential | Section on securing the platform; external penetration test before general availability |
| Low budgets at seed stage | Medium | Medium | Free tier for readiness scans, paid for continuous monitoring and the auditor portal |

**Legal and positioning caveats.**

- Tripwire prepares companies for SOC 2; it does not certify them. Marketing must never say “get SOC 2 certified with Tripwire”.
- We never draft auditor opinions or management assertions that pretend to be testing results. Management writes its own assertion; the auditor writes the opinion.
- Terms of service must make clear that fix PRs are suggestions reviewed by the customer.

**Open questions.**

- [ ] Which audit firms will act as design partners and review the evidence export format?
- [ ] Open-source the scanner and test catalog from day one, or after the first paying customers?
- [ ] Terraform only for the MVP, or also Pulumi and CloudFormation?
- [ ] Price per employee, per framework, or flat per company?
- [ ] India-first (cost-sensitive, competing with Sprinto) or US-first (higher price, more competition)?

## Appendix

**Glossary**

| Term | Meaning |
| --- | --- |
| AICPA | American Institute of Certified Public Accountants; publishes the Trust Services Criteria |
| Trust Services Criteria (TSC) | The criteria SOC 2 examinations test: security, availability, processing integrity, confidentiality, privacy |
| Common Criteria (CC1–CC9) | The nine groups of Security criteria every SOC 2 covers |
| Control | Something a company does to meet a criterion (e.g. “all staff use MFA”) |
| Evidence | Proof a control exists or operated (API output, logs, approvals) |
| Type I / Type II | Report on control design at a date / on operating effectiveness over a period |
| Observation period | The months a Type II report covers |
| Readiness assessment | A pre-audit review of gaps; what Tripwire automates |
| Drift | A control that was passing and then stopped |
| Trust page | A public page where a company shares its security posture with buyers |

**Sources** (market figures are vendor-reported or aggregator estimates; verify before external use)

- [Compliance automation pricing guide 2026 (UnderDefense)](https://underdefense.com/blog/compliance-automation-pricing/)
- [Sprinto pricing guide 2026 (UnderDefense)](https://underdefense.com/blog/sprinto-pricing/)
- [Vanta vs Drata vs Secureframe (SecureLeap)](https://www.secureleap.tech/blog/soc-2-tools-vanta-drata-secureframe-guide-2025)
- [Vanta vs Drata vs Secureframe in 2026 (Compliance Software Compare)](https://www.compliancesoftwarecompare.com/comparison/vanta-vs-drata-vs-secureframe)
- [Vanta vs Drata vs Secureframe vs Sprinto vs Thoropass (Aliteq)](https://aliteq.com/vanta-vs-drata-vs-secureframe)
- [Vanta questionnaire automation](https://www.vanta.com/products/questionnaire-automation)
- [Introducing the Vanta AI Agent (Business Wire, June 2025)](https://www.businesswire.com/news/home/20250610126271/en/Introducing-the-Vanta-AI-Agent-to-Scale-Security-and-Transform-Trust)
- [Top 10 compliance automation platforms of 2026, incl. Comp AI and Probo (Deepak Gupta)](https://guptadeepak.com/tools/top-10-compliance-automation-platforms-2026/)
- [Comp AI open-source compliance platform (Help Net Security, April 2026)](https://www.helpnetsecurity.com/2026/04/07/comp-ai-open-source-compliance-platform/)
- [Delve review and 2026 controversy (SOC 2 Auditors)](https://soc2-auditors.com/insights/delve-review)
- [The Delve scandal (Captain Compliance)](https://captaincompliance.com/news/the-delve-scandal-fake-soc-2-audits-open-source-code-theft-and-exit-from-y-combinator/)
- [SOC 2 for startups: costs and timing (Complyjet)](https://www.complyjet.com/blog/soc-2-for-startups)
- [State of SOC 2 for startups 2026 (SimpleAudit)](https://simpleaudit.io/research/state-of-soc2-2026)
- [SOC 2 compliance roadmap for startups (Promise Legal)](https://promise.legal/guides/soc2-roadmap)
- [SOC 2 on AWS with Config and Security Hub (AWS Builder Center)](https://builder.aws.com/content/3Kp8N4Mc9K5Lr0Dw4AJLdcVatGm/soc-2-on-aws-automate-compliance-with-config-and-security-hub)
- [SOC 2 Type II implementation guide for engineers (freeCodeCamp)](https://www.freecodecamp.org/news/the-complete-soc-2-type-ii-implementation-guide-for-engineers/)
