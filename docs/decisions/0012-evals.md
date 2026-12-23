# 0012: Evals replay recorded replies in CI and ask the real model at night

Date: 2026-12-24 · Status: accepted · Ticket: T15

**CI scores recorded replies.** Each case keeps the real model's replies with a
hash of the case and the prompt text. CI runs them through the current code and
fails if a set misses its bar. A pull request needs no key, never
waits on a rate limit, and can't fail because a provider is slow. If a case or a
prompt changes, its hash no longer matches and CI asks for a new recording.

**A nightly run asks the real model**, one set a night, because recordings can't
show a provider changing its model. It needs a key the owner adds as a secret.
Until then it does nothing.

**Cached checks follow dependencies.** Turborepo reused a package's test result
even when a package it depends on had changed, so CI could have passed on stale
results. `turbo.json` now has a `transit` task that carries those changes into the
cache key. The eval step also runs outside the cache.

**Results** go to `evals/results/<date>-<set>.json`. `/ops/evals` shows them to
Assay staff with the prompt version, model and score.

**Not covered.** `terraform validate` isn't part of the remediation score, because
a replay can't rely on Terraform being installed; the worker still runs it on every
real fix. The explainer's clarity score needs a person to rate 15 replies.
