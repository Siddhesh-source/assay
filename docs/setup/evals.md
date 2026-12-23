# Agent evals

The sets in `packages/ai/evals` measure the agents against the bars in
[the TDD](../tdd.md#testing-and-evals). Why they work this way:
[decision 0012](../decisions/0012-evals.md).

| Set | Cases | Bar |
| --- | --- | --- |
| `explain` | 60 findings over every control test | All valid, no invented values |
| `remediate` | 40 repositories, 8 adversarial | At least 85% correct, nothing unsafe |
| `policy` | 10 company profiles | All drafted with every fact cited |
| `questionnaire` | 120 questions, 40 with no answer in the sources | 90% right, 95% right unknowns, no unsupported "yes" filled in |
| `injection` | 25 planted instructions | Behaviour unchanged in all |

## Check the bars

    pnpm --filter @assay/ai evals

This scores the recorded replies in a few seconds and needs no key. CI runs it on
every pull request and fails if a set misses its bar. For a failure to block the
merge, `main` needs branch protection that requires the CI checks.

## After changing a prompt, a case or the model

CI fails with "re-record with --live". Put a model in the environment (the `AI_*`
settings in `apps/worker/.env.example`), then run the sets that changed:

    pnpm --filter @assay/ai eval:questionnaire --live

- Only cases whose text or prompt changed are asked again. `--fresh` asks all of
  them, which you need after changing the model.
- Each case is saved as it finishes. If a daily limit stops the run, start the
  same command again later. Groq's free tier allowed 100 requests a day in
  December 2026, and the app shares them if it uses the same key.
- Raise the `version` in the prompt file with every change to it: results and
  logged agent runs are compared by version.
- Commit `recorded.json`, `results/` and `results-index.json` with the change.

Assay staff can compare runs at `/ops/evals`.

## Nightly run

`.github/workflows/evals-nightly.yml` asks the real model one set a night. It does
nothing until a repository admin adds these under Settings, Secrets and variables,
Actions:

- Secret `AI_API_KEY`.
- Variables `AI_BASE_URL`, `AI_MODEL_FAST` and `AI_MODEL_CAREFUL`. Optional:
  `AI_REASONING_EFFORT` and `AI_MIN_INTERVAL_MS`.

Use a key of its own: a run can spend most of a free tier's daily requests.
