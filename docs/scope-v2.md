# Scope for v2: prove it held

25 December 2026 · Proposed, not started · Builds on [v1](benchmarks/v1.md) and [scope.md](scope.md)

v1 answers "is this control passing now?" An auditor asks **"did it hold for the whole period, and
what happened when it didn't?"** v1 already collects the answer every hour. It just never shows it.
v2 shows it, lets an auditor check it without trusting us, and finishes the product around it.

No new integrations, frameworks or agents.

## Why this, and not more features

**The auditor's question is about time.** An audit firm puts it plainly: a screenshot from 15
December says nothing about 16 December ([Accorp](https://accorppartners.com/blogs/soc-2/we-enabled-mfa-isnt-evidence-anymore-what-soc-2-auditors-actually-check-in-2026)).
The same firm looks for who reviewed an alert, when, and what they did. An engineer who owned an
audit found that half the requests came down to who did this, and when
([Sybill](https://www.sybill.ai/blogs/soc-2-audit)).

**Platform reports aren't enough on their own.** Auditors may treat them as support and go back to
the source ([The SOC 2](https://www.thesoc2.com/post/evidence-collection-automation-what-soc2-auditors-actually-accept)).
Audit quality is also under pressure: AICPA peer reviewers now look for identical reports and
sample sizes across clients, and at how firms use SOC platforms
([Journal of Accountancy, May 2026](https://www.journalofaccountancy.com/issues/2026/may/aicpa-guides-peer-reviewers-to-address-soc-2-risks/)).
Evidence an auditor can check alone helps them show their own work.

**"We open the pull request" is no longer ours alone.** Vanta's plugin for Claude Code now writes a
fix for a failing test and opens a pull request
([docs](https://developer.vanta.com/docs/vanta-mcp); the server behind it is in beta). [scope.md](scope.md) called this our wedge and
rated the risk high. Fixes stay, but they can't be the headline. Proof can: one independent review
says Vanta exports past test results one test at a time
([SOC2Auditors](https://soc2auditors.org/insights/vanta-review/)).

## What v1 gets wrong today

Found by reading the code and measuring, not from users.

| Gap | Effect |
| --- | --- |
| The auditor portal shows only each check's latest result | The question that matters for Type II has no screen |
| The 14-day chart uses each day's last result, and repeats it across days with no scan | A break fixed the same day disappears, and **a missed day looks like a pass** |
| The CSV has hashes, but not the payload hash or run ID they are made from | Nobody can check the chain without our server |
| A closed finding keeps no words from a person | "What did you do about it?" is answered elsewhere |
| "Risk accepted" is a filter nothing can set | A dead end on a main screen |

## What we build

### 1. The period record

Pick an audit period and see every check across it: when it held, when it broke, when Assay wasn't
looking. It replaces the portal's Controls table, and owners reach it from the overview's chart.
The figures here are made up:

```
1 Oct to 31 Dec                                       Held   Breaks   Not checked
GH-03  Force pushes blocked   ████████████████████    100%   0        0 h
GH-02  Reviews required       ███████▒▒████████████   97%    1        0 h
AWS-06 Logging on             ██████████░░░█████████  100%   0        61 h
```

- **Missing time is never a pass.** It is drawn, counted and named, even when that looks bad.
- "Held" is the share of *checked* time, always shown beside the time not checked.
- Open a break to read its story: found, alert sent, note, pull request, passed again. Each step
  links to its evidence record.

**Done when** a test period with a break fixed within the hour, a missed day and a changed test
version shows all three correctly, for an owner and an auditor.

### 2. One note on each break

When a finding closes, Assay asks one question: *what happened, and what did you do?* The person's
words, name and time are stored append-only and appear in the story. Assay never writes them.
The same form accepts a risk, with a reason and an end date, so that status starts working.

**Done when** every closed finding shows a note or says "no note", and an accepted risk reopens on
its date.

### 3. An evidence pack that checks itself

One download for the period: the period record, every evidence record with its raw payload, the
daily chain heads, the list of merged pull requests with approvers for sampling, and a short script
that checks the chain offline. An auditor can read the script in a few minutes.

**Done when** the script passes on a machine with no network, and names the exact record after one
byte is changed.

### 4. Finish what is there

| Today | v2 |
| --- | --- |
| The overview takes 52 database statements. On a remote database each trip adds up | 20 or fewer |
| Evidence sends 299 KB of HTML | Under 100 KB |
| The landing page blocks a slow phone for 379 ms | Under 200 ms |
| No speed check in CI | A pull request that breaks these limits fails |
| Sign-in and invitation emails are bare text | Designed, readable without images, with the same words |
| No tab icon, no preview when a trust page link is shared | Both |
| PDF export is a table of hashes | Opens with the period record, laid out to be read |

### 5. Ready for a first customer

- Deployed, with backups restored once as a drill ([deployment guide](setup/deployment.md)).
- Error tracking, and an alert when the hourly scan is late. v1 has neither.
- A real AWS account and a real Google Workspace connected and scanned.
- Delete an organisation and all its data on request. Promised in [scope.md](scope.md), not built.
  Evidence is append-only, so this needs a decision record first.
- Terms and a privacy page, written with a lawyer.

## Order

| Step | Ships | Gate |
| --- | --- | --- |
| 1 | Deployment, error tracking, real accounts | A week of hourly scans with no missed hour we can't explain |
| 2 | Period record and notes | Someone who didn't build it can say, from the screen, when a check broke and why |
| 3 | Evidence pack | An auditor checks it without our help |
| 4 | Section 4, through every step | The limits hold in CI |

Deployment comes first because a period record needs real days in it, and those can't be hurried.

## The quality bar

"The simplest way to increase quality is to reduce scope"
([Karri Saarinen, Linear](https://www.figma.com/blog/karri-saarinens-10-rules-for-crafting-products-that-stand-out/)).

1. A screen earns its place by answering a question someone asked. Name the question in the pull request.
2. New screens replace or extend old ones. Navigation gets no new items in v2.
3. Say the uncomfortable thing: gaps, unknowns and failures are shown first and in plain words.
4. Every state is designed: loading, empty, error, one row, a thousand rows, both themes, a phone.
5. Every claim on screen links to its record.

## Left out, and why

| Idea | Why not now |
| --- | --- |
| More integrations (GCP, Azure, Okta, Jira) | Others compete on the count. Add one when a signed customer needs it |
| ISO 27001, HIPAA | No customer has asked |
| Access reviews | Auditors do ask for them. The first candidate after v2, once one tells us the format |
| An MCP server or editor plugin | Vanta has one. Ours would copy a feature, not answer a question |
| A chat assistant | Every answer it could give should already be on the screen |
| Vendor risk, training, device checks | Separate products |
| A readiness score | One number hides which check failed. v1 names every check instead |
| Auto-merging fixes | Breaks the rule that a person decides |

## How we'll know

| Question | Measure | Target |
| --- | --- | --- |
| Can an auditor use it? | One auditor reviews a real evidence pack | Yes, in writing |
| Is the record complete? | Hours in the period with a scan | 99% |
| Do people leave notes? | Closed findings with a note | 80% |
| Is it trusted? | Findings a customer says are wrong | Under 5%, as in scope.md |

These targets are our judgement, to be corrected by the first customer.

## To decide first

1. **Who is the auditor?** Sections 1 and 3 are designed from articles. An hour with one CPA
   comes before any code.
2. **What to say on the landing page** now that opening pull requests isn't unique.
3. **The 2027 criteria.** The AICPA published [draft changes](https://aicpa-cima.com/resources/download/aicpa-exposure-drafts-proposed-2027-soc-2-trust-services-criteria-and-description-criteria)
   on 16 November 2026. We haven't read them in full. Check them against our CC6 to CC8 mapping
   before designing the period record, and build nothing until they are final.

## How far to trust the sources

Accorp and The SOC 2 sell audits. SOC2Auditors carries ads, one from a Vanta competitor. The Vanta
details come from its own documentation and that review, not from using the product. None of this
replaces talking to users, and we haven't yet.
