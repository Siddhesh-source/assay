# 0008: Policies are drafted by a staged pipeline, not one model call

Date: 2026-12-18 · Status: accepted · Ticket: T13 (#126)

**Why.** The first live eval of the single-call policy agent rejected both
cases it ran, even after a repair. A probe found three causes:

- **Shallow drafts.** Every agent ran at `AI_REASONING_EFFORT=low`, so the
  drafter barely reasoned (first replies in about 2 s).
- **Repair made it worse.** The repair round regenerated the whole document,
  so fixing one sentence produced new problems elsewhere.
- **The keyword post-check was wrong both ways.** It rejected a citation placed
  after the full stop, and it passed 4 of 8 invented sentences: an invented
  region, an invented approval process, a misused number and a contradiction.

**What.** Code runs the steps; models do narrow jobs
(`packages/ai/src/policy-pipeline.ts`):

1. **Draft** (`agent.policy`, careful tier, medium reasoning, temperature 0.2;
   high reasoning spent the whole 6,000-token budget thinking in the first live run).
   The draft is returned as sentences, each `{kind: fact | rule | question,
   text, cites, quote}`. Code renders the markdown, so citations can't be
   misplaced. The agent's own check is structural only (outline, length).
2. **Verify** (code, `policy-verify.ts`):
   - a fact cites evidence and quotes it word for word;
   - tools, numbers, settings, cadences, roles and places are backed by the
     cited evidence;
   - ids exist; no "SOC 2 compliant"; no markup.
3. **Judge** (`agent.policy-check`, check tier, temperature 0). One batched
   request per round. Every cited sentence that code passed is marked
   supported, contradicted or unsupported. This catches what keywords can't
   ("no MFA" when it is on; "all keys rotated" when one failed). If the judge
   can't answer, code's checks stand and the run records `judged: false`.
   A rule is a commitment the evidence can't state, so for rules the judge
   decides only contradictions; code has already checked their details.
4. **Repair** (`agent.policy-repair`, fast tier). Only the failing sentences are
   sent, each with its problems; each is replaced, turned into a question or
   deleted. At most two rounds, and only while problems keep falling.
5. **Fallback** (code). A sentence still failing becomes an
   `[OWNER TO CONFIRM]` question. The draft is kept, and approval stays blocked
   until the owner answers. A draft now fails only if it can't follow the
   outline.

**Skills.** Shared instructions live in `prompts/skills/*.md`
(`evidence-discipline`, `policy-style`). An agent lists them in its frontmatter
(`skills: a, b`), and `loadPrompt` composes them into the system prompt and the
version (`3+evidence-discipline@1+policy-style@1`). So a skill edit invalidates
every recorded eval that used it.

**Settings per agent.** `AgentSpec.reasoningEffort` overrides
`AI_REASONING_EFFORT` per call. `AI_MODEL_CHECK` routes the judge to its own
model; a different model family has different blind spots. It falls back to
`AI_MODEL_FAST`.

**Measured, not assumed.**
- `policy-verify.test.ts` holds labelled sentences that code must accept or
  reject, plus the two cases only the judge can see, so the gap stays visible.
  Add every bad draft found.
- `evals/policy` replays recorded replies in CI and scores drafted cases,
  first-pass problems by type, fallback rate (at most 15%), requests and tokens.
  `--live` also writes a JSONL trace of every call and stage.

**Model calls are hardened for every agent** (`generate()` and the provider):
- **Constrained decoding.** An agent with `strictSchema` sends its Zod output schema as a strict
  JSON Schema (`strict-schema.ts`), so the reply can't come back the wrong shape. In one live
  run, gpt-oss split a section into loose strings; strict mode stopped that. If a model refuses
  the schema, the provider drops to JSON mode for good, and Zod still checks every reply.
- **Truncation.** A reply that stops at `maxTokens` is retried as "cut off", not with the
  symptoms of the cut. High reasoning spent the whole budget in the first run.
- **Refused JSON.** Groq answers 400 `json_validate_failed` with the model's text; that text
  goes to the normal repair round instead of failing the job.
- **Rate limits** (`rate-limits.ts`). The provider reports Groq's `x-ratelimit-*` headers to a
  gate per key and model. The gate waits for the token window, and stops before a call when
  the day's requests are gone. Per-minute 429s and 5xx are retried with the wait the provider
  asks for. A daily limit fails at once.
- **Second key.** `AI_API_KEY_FALLBACK` is used only when the primary key hits a limit or is
  refused, and the primary is skipped until it resets. Both keys must have separate quotas.
- **Reply cache for evals.** `--live` reuses identical calls from `evals/policy/.cache`
  (gitignored; `--fresh` skips it), so re-running after a code change only pays for calls that
  changed. Production never caches.

**Measured** (gpt-oss-120b on every tier, 10 sample companies, 2026-12-18):

| | Single call (v2) | Pipeline |
|---|---|---|
| Policies drafted | 0 of 2 tried | 10 of 10 |
| Sentences turned into owner questions | n/a | 0.8% |
| Requests per policy | 2 (draft + repair) | 4.5 on average |
| Problems found on first pass | invisible to the old checker | 28 by code, 9 by the judge |

Every first draft had problems, mostly invented details. The repair round fixed all but one
of 37. So the pipeline, not the first draft, is what makes these policies safe to show.

**Cost.** A clean draft takes 2 requests (draft and judge). Each repair round
adds 2 (repair and re-judge), so at most 6 per policy plus one structural retry.
