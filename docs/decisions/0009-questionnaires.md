# 0009: Questionnaire answers are rows, and unsure ones block the export

Date: 2026-12-23 · Status: accepted · Ticket: T14

**Storage.** A questionnaire is a `documents` row (`questionnaire_answer`) with one
`questionnaire_answers` row per question. Rows let a long run save as it goes,
resume after a failure and be reviewed one at a time.

**Sources.** The agent sees approved policies, each check's latest result (the
worst across accounts) and earlier answers a person approved. Drafts and
unreviewed answers are never sources.

**Routing.** Code decides, not the model. An answer is `ready` only if it cites a
source it was given, has confidence of at least 0.7, isn't "unknown", and its
numbers and claims match what it cites. A database check repeats the first three.
Everything else is `needs_review`, with the reason shown.

**Export.** Refused (409) while any answer is pending or needs review. When a
person changes an answer it becomes theirs: the agent's citations are dropped,
because they backed different words, and the export says a person answered.

**CSV and paste, not XLSX.** Both cover a spreadsheet export without a parser for
a zipped binary format handling untrusted files. The export is CSV too, with
formula cells neutralised.

**Evals.** 24 synthetic questions, replayed in CI from recorded replies. The bar is
the TDD's (accuracy 0.90, unknowns 0.95) plus no unsupported "yes" filled in.

## Known miss, to improve later

The live run on 2026-12-23 (prompt v2) scored 0.933 on accuracy and 1.0 on unknowns.
One question, `q04` (is the database encrypted at rest), came back "partial" where
the sources support "yes", and it was confident enough to be `ready`. It undersells;
it doesn't overclaim. The owner accepted it for now.

The gate was first "no wrong answer filled in". It is now "no unsupported yes"
(`overclaims` is 0), because a false "yes" to a customer is the costly mistake. The
looser gate is part of what we accepted.

To revisit, in this order:

1. Send a `ready` "partial" or "no" to a person when every check it cites passes.
   That is code, so it holds for any model.
2. Teach the prompt when "partial" applies, with a passing and a mixed example.
3. Add more questions like `q04`, re-record, then restore the stricter gate.
