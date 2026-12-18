import { z } from "zod";
import { AgentOutputError, generate, type AgentSpec, type RunCtx } from "./generate";
import { PolicyCitation } from "./policies";
import { policyAgent, type PolicyDraft, type PolicyInput } from "./policy";
import { eachSentence, PolicySentence, renderClaims, type PolicyClaims } from "./policy-claims";
import { countByCode, verifySentence, type ProblemCode, type SentenceProblem } from "./policy-verify";
import { loadPrompt, renderTemplate } from "./prompt-file";
import { ProviderError } from "./provider";

// The policy pipeline: the code runs the steps, models do only the narrow jobs.
//
//   draft (careful) → verify (code) → judge (check) → repair failing sentences (fast) → … → fallback (code)
//
// The draft is never thrown away for a bad sentence: what still fails after repair becomes an
// [OWNER TO CONFIRM] question, which blocks approval until a person answers it.

// ---- The judge: one batched request per round, every cited sentence against its evidence. ----

export const JudgeInput = z.object({
  claims: z.array(z.object({ id: z.string(), kind: z.string(), text: z.string(), quote: z.string(), cited: z.string() })).min(1).max(120),
});
export type JudgeInput = z.infer<typeof JudgeInput>;
export const JudgeOutput = z.object({
  verdicts: z.array(z.object({ id: z.string(), verdict: z.enum(["supported", "contradicted", "unsupported"]), reason: z.string().max(400).default("") })),
});
export type JudgeOutput = z.infer<typeof JudgeOutput>;

const judgePrompt = loadPrompt("policy-check");
export const policyJudgeAgent: AgentSpec<JudgeInput, JudgeOutput> = {
  id: judgePrompt.agent,
  promptVersion: judgePrompt.version,
  tier: "check",
  strictSchema: true,
  temperature: 0,
  reasoningEffort: "medium",
  maxTokens: 4000,
  input: JudgeInput,
  output: JudgeOutput,
  render: (input) => ({ system: judgePrompt.system, user: renderTemplate(judgePrompt.user, { claims: input.claims }) }),
  check: (input, out) => {
    const asked = new Set(input.claims.map((c) => c.id));
    const given = out.verdicts.map((v) => v.id);
    const missing = [...asked].filter((id) => !given.includes(id));
    const extra = given.filter((id) => !asked.has(id));
    return [...(missing.length ? [`Give a verdict for ${missing.join(", ")}.`] : []), ...(extra.length ? [`${extra.join(", ")} isn't a claim id.`] : [])];
  },
};

// ---- The repairer: only the failing sentences, each with its problems. ----

export const RepairInput = z.object({
  policy: z.string(),
  evidence: z.array(PolicyCitation),
  sentences: z.array(z.object({ id: z.string(), json: z.string(), problems: z.string() })).min(1).max(60),
});
export type RepairInput = z.infer<typeof RepairInput>;
export const RepairOutput = z.object({
  fixes: z.array(z.object({ id: z.string(), action: z.enum(["replace", "question", "delete"]), sentence: PolicySentence.nullish() })),
});
export type RepairOutput = z.infer<typeof RepairOutput>;

const repairPrompt = loadPrompt("policy-repair");
export const policyRepairAgent: AgentSpec<RepairInput, RepairOutput> = {
  id: repairPrompt.agent,
  promptVersion: repairPrompt.version,
  tier: "fast",
  strictSchema: true,
  temperature: 0.2,
  reasoningEffort: "medium",
  maxTokens: 4000,
  input: RepairInput,
  output: RepairOutput,
  render: (input) => ({ system: repairPrompt.system, user: renderTemplate(repairPrompt.user, input) }),
  check: (input, out) => {
    const asked = new Set(input.sentences.map((s) => s.id));
    const missing = [...asked].filter((id) => !out.fixes.some((f) => f.id === id));
    return [
      ...(missing.length ? [`Give a fix for ${missing.join(", ")}.`] : []),
      ...out.fixes.flatMap((f) => [
        ...(asked.has(f.id) ? [] : [`${f.id} isn't one of the sentences to fix.`]),
        ...(f.action !== "delete" && !f.sentence ? [`${f.id}: "${f.action}" needs a sentence.`] : []),
      ]),
    ];
  },
};

// ---- The pipeline. ----

export type PipelineStage = "draft" | "verify" | "judge" | "repair" | "fallback" | "done";
export type TraceEvent = { stage: PipelineStage; round: number; sentences: number; problems: Partial<Record<ProblemCode, number>>; note?: string };

export type PipelineReport = {
  sentences: number;
  /** Problems found before any repair: what the writer got wrong on its own. */
  firstPass: Partial<Record<ProblemCode, number>>;
  rounds: number;
  /** Sentences turned into owner questions because repair couldn't make them true. */
  fallbacks: number;
  judged: boolean;
  requests: number;
};
export type PipelineResult = { draft: PolicyDraft; claims: PolicyClaims; report: PipelineReport };
export type PipelineOptions = { maxRepairRounds?: number; judge?: boolean; trace?: (event: TraceEvent) => void };

const citedText = (input: PolicyInput, cites: readonly string[]) =>
  cites
    .map((id) => input.evidence.find((e) => e.id === id))
    .filter((e): e is PolicyCitation => e !== undefined)
    .map((e) => `[${e.id}] ${e.summary}`)
    .join("\n");

/** Asks the judge about every cited sentence among `ids`. Returns its objections. */
async function judge(input: PolicyInput, claims: PolicyClaims, ids: ReadonlySet<string>, ctx: RunCtx): Promise<SentenceProblem[]> {
  const asked = [...eachSentence(claims)]
    .filter(({ id, sentence }) => ids.has(id) && sentence.cites.length > 0)
    .map(({ id, sentence }) => ({ id, kind: sentence.kind, text: sentence.text, quote: sentence.quote ?? "", cited: citedText(input, sentence.cites) }));
  if (asked.length === 0) return [];
  const { verdicts } = await generate(policyJudgeAgent, { claims: asked }, ctx);
  const kindOf = new Map(asked.map((a) => [a.id, a.kind]));
  return verdicts
    .filter((v) => v.verdict !== "supported")
    // A rule is a commitment, not a report: code already checked that its details are backed, so
    // the judge's say on a rule is only whether the evidence contradicts it.
    .filter((v) => !(v.verdict === "unsupported" && kindOf.get(v.id) === "rule"))
    .map((v) => ({ id: v.id, code: v.verdict === "contradicted" ? ("contradicted" as const) : ("unsupported" as const), message: `A reviewer found this ${v.verdict}: ${v.reason || "the cited evidence doesn't back it"}.` }));
}

const replaceSentence = (claims: PolicyClaims, id: string, next: PolicySentence | null): PolicyClaims => ({
  ...claims,
  sections: claims.sections.map((section, si) => ({
    ...section,
    sentences: section.sentences.flatMap((s, i) => (`s${si}.${i}` === id ? (next ? [next] : []) : [s])),
  })),
});

/** Code's last word: a sentence that can't be made true becomes a question for the owner. */
function asQuestion(s: PolicySentence): PolicySentence {
  const said = s.text.replace(/[[\]]/g, "").slice(0, 220);
  return { kind: "question", text: "", cites: [], quote: undefined, question: said ? `Is this accurate, and what are the details? "${said}"` : "What should this say?", bullet: s.bullet };
}

/** A deleted sentence must not leave a section empty. */
function keepSectionsNonEmpty(claims: PolicyClaims): PolicyClaims {
  return {
    ...claims,
    sections: claims.sections.map((s) => (s.sentences.length ? s : { ...s, sentences: [{ kind: "question" as const, text: "", cites: [], quote: undefined, question: `What should the "${s.heading}" section say?`, bullet: false }] })),
  };
}

/**
 * Drafts one policy through the whole pipeline. Throws only what the caller must handle: an
 * AgentOutputError when the writer can't produce the outline, or a provider error (rate limit).
 */
export async function runPolicyPipeline(input: PolicyInput, ctx: RunCtx, opts: PipelineOptions = {}): Promise<PipelineResult> {
  const maxRounds = opts.maxRepairRounds ?? 2;
  let requests = 0;
  const counted: RunCtx = { ...ctx, log: async (r) => void (requests++, await ctx.log(r)) };
  const trace = (stage: PipelineStage, round: number, claims: PolicyClaims, problems: readonly SentenceProblem[], note?: string) =>
    opts.trace?.({ stage, round, sentences: [...eachSentence(claims)].length, problems: countByCode(problems), note });

  let claims = await generate(policyAgent, input, counted);
  trace("draft", 0, claims, []);

  const verify = (c: PolicyClaims) => [...eachSentence(c)].flatMap(({ id, sentence }) => verifySentence(input, sentence, id));
  let judged = opts.judge !== false;
  const judgeSafely = async (c: PolicyClaims, ids: ReadonlySet<string>, round: number): Promise<SentenceProblem[]> => {
    if (!judged) return [];
    try {
      return await judge(input, c, ids, counted);
    } catch (error) {
      // A judge that can't answer leaves code's checks standing; the report says it didn't run.
      if (!(error instanceof AgentOutputError) && !(error instanceof ProviderError)) throw error;
      judged = false;
      trace("judge", round, c, [], `judge unavailable: ${error.message.slice(0, 120)}`);
      return [];
    }
  };

  // Judge objections are kept per sentence object: ids shift when a repair deletes a sentence, and a
  // sentence the repairer left alone keeps its objection.
  const objected = new Map<PolicySentence, SentenceProblem[]>();
  const judgeAndRemember = async (c: PolicyClaims, ids: ReadonlySet<string>, round: number) => {
    const found = await judgeSafely(c, ids, round);
    const byId = new Map([...eachSentence(c)].map((x) => [x.id, x.sentence]));
    for (const p of found) {
      const sentence = byId.get(p.id);
      if (sentence) objected.set(sentence, [...(objected.get(sentence) ?? []), p]);
    }
    return found;
  };
  const allProblems = (c: PolicyClaims, deterministic: readonly SentenceProblem[]) => [
    ...deterministic,
    ...[...eachSentence(c)].flatMap(({ id, sentence }) => (objected.get(sentence) ?? []).map((p) => ({ ...p, id }))),
  ];

  // Round 0: code checks everything, the judge checks what code passed.
  let problems = verify(claims);
  trace("verify", 0, claims, problems);
  const failing = new Set(problems.map((p) => p.id));
  const objections = await judgeAndRemember(claims, new Set([...eachSentence(claims)].map((s) => s.id).filter((id) => !failing.has(id))), 0);
  if (judged) trace("judge", 0, claims, objections);
  problems = allProblems(claims, problems);
  const firstPass = countByCode(problems);

  let round = 0;
  while (problems.length > 0 && round < maxRounds) {
    round++;
    const byId = new Map<string, SentenceProblem[]>();
    for (const p of problems) byId.set(p.id, [...(byId.get(p.id) ?? []), p]);
    const sentences = [...eachSentence(claims)].filter(({ id }) => byId.has(id));
    let fixes: RepairOutput["fixes"];
    try {
      ({ fixes } = await generate(
        policyRepairAgent,
        {
          policy: `${input.policy.title}: ${input.policy.purpose}`,
          evidence: input.evidence,
          sentences: sentences.map(({ id, sentence }) => ({ id, json: JSON.stringify(sentence), problems: (byId.get(id) ?? []).map((p) => `- ${p.message}`).join("\n") })),
        },
        counted,
      ));
    } catch (error) {
      if (!(error instanceof AgentOutputError)) throw error;
      trace("repair", round, claims, problems, "repairer gave no usable fixes");
      break;
    }
    const before = new Set([...eachSentence(claims)].map((x) => x.sentence));
    // Apply from the last sentence back, so deletions don't shift the ids still to apply.
    for (const fix of [...fixes].sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }))) {
      const next = fix.action === "delete" ? null : fix.sentence ? { ...fix.sentence, kind: fix.action === "question" ? ("question" as const) : fix.sentence.kind } : null;
      claims = replaceSentence(claims, fix.id, next);
    }
    claims = keepSectionsNonEmpty(claims);
    const recheck = verify(claims);
    const stillFailing = new Set(recheck.map((p) => p.id));
    // The judge sees only sentences the repair wrote that code now passes.
    const written = new Set([...eachSentence(claims)].filter(({ id, sentence }) => !before.has(sentence) && !stillFailing.has(id)).map(({ id }) => id));
    await judgeAndRemember(claims, written, round);
    const next = allProblems(claims, recheck);
    trace("repair", round, claims, next);
    const improved = next.length < problems.length;
    problems = next;
    if (!improved) break;
  }

  // Whatever is still wrong becomes a question: the draft survives, approval waits for the owner.
  let fallbacks = 0;
  if (problems.length > 0) {
    const ids = new Set(problems.map((p) => p.id));
    claims = {
      ...claims,
      sections: claims.sections.map((section, si) => ({
        ...section,
        sentences: section.sentences.map((s, i) => (ids.has(`s${si}.${i}`) ? (fallbacks++, asQuestion(s)) : s)),
      })),
    };
    trace("fallback", round, claims, problems, `${fallbacks} sentence(s) became owner questions`);
  }

  const leftover = verify(claims);
  if (leftover.length) throw new Error(`The policy pipeline left ${leftover.length} unchecked problem(s); this is a bug.`);
  trace("done", round, claims, []);
  return {
    draft: renderClaims(claims),
    claims,
    report: { sentences: [...eachSentence(claims)].length, firstPass, rounds: round, fallbacks, judged, requests },
  };
}
