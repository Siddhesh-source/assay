// @assay/ai: the model gateway. Models explain and draft; they never decide pass or fail.
export { AiEnv, providersFromEnv } from "./config";
export { createFakeProvider, type FakeProvider, type FakeReply } from "./fake";
export { AgentOutputError, generate, tryJson, type AgentRunRecord, type AgentSpec, type RunCtx, type Tier } from "./generate";
export { explainAgent, ExplainInput, Explanation, explainProblems, inventedValues } from "./explain";
export { MAX_REPO_FILES, remediateAgent, RemediateInput, RemediationProposal, type RemediationCheck } from "./remediate";
export { policyAgent, PolicyDraft, policyEvidence, PolicyInput, testSummary, type TestFact } from "./policy";
export { DraftAnswer, QUESTION_BATCH, questionnaireAgent, QuestionnaireDraft, QuestionnaireInput, reviewReason, selectSources } from "./questionnaire";
export { eachSentence, PolicyClaims, PolicySentence, renderClaims, renderSentence, SENTENCE_KINDS, type RenderedPolicy, type SentenceKind } from "./policy-claims";
export { backs, claimsIn, countByCode, MAX_POLICY_WORDS, PROBLEM_CODES, structuralProblems, verifyClaims, verifySentence, type ProblemCode, type SentenceProblem } from "./policy-verify";
export {
  policyJudgeAgent,
  policyRepairAgent,
  runPolicyPipeline,
  type PipelineOptions,
  type PipelineReport,
  type PipelineResult,
  type PipelineStage,
  type TraceEvent,
} from "./policy-pipeline";
export { MAX_PR_TITLE, RemediationEdit, shortenTitle } from "./remediation";
export { createOpenAICompatibleProvider, type OpenAICompatibleConfig } from "./openai-compatible";
export { ProviderError, type Completion, type CompletionRequest, type ModelProvider, type Msg, type ReasoningEffort, type Usage } from "./provider";
export { composePrompt, loadPrompt, loadSkill, parsePromptFile, parseSkillFile, renderTemplate, type PromptFile, type Skill } from "./prompt-file";
export { dbRunLogger } from "./run-log";
export { requestKey, withReplyCache } from "./reply-cache";
export { strictJsonSchema } from "./strict-schema";
export { createPacer, paced } from "./pace";
export { createRateGate, estimateTokens, gated, parseDuration, parseRateHeaders, withFallback, withRetry, type RateGate, type RateLimits } from "./rate-limits";
export { assertNoSecrets, SecretInPromptError, shannonEntropy } from "./secrets";
