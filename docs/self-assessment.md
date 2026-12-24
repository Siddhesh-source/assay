# Self-assessment

Assay's own checks, run on Assay's own repository.

- **When:** 24 December 2026, 06:58 UTC
- **What:** `Siddhesh-source/assay` only
- **How:** a read-only scan through Assay's GitHub App, connector and tests

This is not an audit and not a SOC 2 report. Only a licensed CPA firm can issue one.

## Result: 2 of 5 checks pass

| Check | SOC 2 | Result | What Assay saw |
| --- | --- | --- | --- |
| GH-02 One approving review before a merge | CC8.1 | **Fail** | `main` is protected, but asks for no review |
| GH-03 Force pushes to `main` blocked | CC8.1 | Pass | Blocked, for admins too |
| GH-04 Every merged PR had an approval | CC8.1 | **Fail** | 80 of 80 merged since 25 September had none |
| GH-05 Dependabot alerts on | CC7.1 | **Fail** | Alerts are off |
| GH-06 Secret scanning on | CC6.1 | Pass | On, with push protection |

GH-01 (two-factor sign-in for every member) doesn't apply: the repository belongs
to a personal account, not an organisation.

## What the failures mean

**GH-02 and GH-04: nobody reviews the code.** One person writes and merges every
change, and GitHub doesn't let people approve their own pull requests. What stands
in for a second pair of eyes today is automatic: `main` accepts a change only after
lint, types, tests, agent evals and browser tests pass. That lowers the risk. It
doesn't meet the control, and an auditor would say so.

*To pass:* add a second reviewer, then require one approval on `main`. GH-04 looks
back 90 days, so it turns green 90 days after the last unreviewed merge.

**GH-05: alerts are off.** Dependabot already opens version updates, and CI stops on
a known high-severity vulnerability. Neither warns about a problem found after a
merge.

*To pass:* turn on Dependabot alerts in the repository's security settings.

## What it caught in Assay itself

The first run said secret scanning was off. It was on. GitHub leaves that setting out
of the list Assay was reading, so GH-06 would have failed for every customer. The
test data included the field, which hid the mistake. The connector now reads each
repository's own page.

## Next phase

| System | Checks | Why not yet |
| --- | --- | --- |
| AWS | 8 | Assay's own AWS account isn't connected ([guide](setup/aws.md)) |
| Google Workspace | 4 | Assay's own Workspace isn't connected ([guide](setup/google-workspace.md)) |
