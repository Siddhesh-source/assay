// @assay/ai: the model gateway. Models explain and draft; they never decide pass or fail.
export { AiEnv, providersFromEnv } from "./config";
export { createFakeProvider, type FakeProvider, type FakeReply } from "./fake";
export { AgentOutputError, generate, tryJson, type AgentRunRecord, type AgentSpec, type RunCtx, type Tier } from "./generate";
export { explainAgent, ExplainInput, Explanation, explainProblems, inventedValues } from "./explain";
export { MAX_REPO_FILES, remediateAgent, RemediateInput, RemediationProposal, type RemediationCheck } from "./remediate";
export { claimsIn, MAX_POLICY_WORDS, policyAgent, PolicyDraft, policyEvidence, PolicyInput, policyProblems, type TestFact } from "./policy";
export { MAX_PR_TITLE, RemediationEdit, shortenTitle } from "./remediation";
export { createOpenAICompatibleProvider, type OpenAICompatibleConfig } from "./openai-compatible";
export { ProviderError, type Completion, type CompletionRequest, type ModelProvider, type Msg, type Usage } from "./provider";
export { loadPrompt, parsePromptFile, renderTemplate, type PromptFile } from "./prompt-file";
export { dbRunLogger } from "./run-log";
export { createPacer, paced } from "./pace";
export { assertNoSecrets, SecretInPromptError, shannonEntropy } from "./secrets";
