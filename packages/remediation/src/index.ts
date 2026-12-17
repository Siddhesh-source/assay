// @assay/remediation: fix requests and the post-model guardrails.
export { requestFix, type FixRequest } from "./request";
export { approveFix, discardFix, recordMerge, type Actor, type ReviewState } from "./review";
export { changedLineCount, diffLines, MAX_DIFF_LINES, type DiffLine } from "./diff";
export {
  applyEdits,
  DEFAULT_IAC_FOLDERS,
  iamCheck,
  iamValues,
  MAX_CHANGED_LINES,
  normaliseFolder,
  pathAllowed,
  runGuardrails,
  type Edit,
  type FileChange,
  type GuardrailResult,
  type GuardrailRule,
  type RepoFile,
} from "./guardrails";
// The Terraform sandbox spawns processes: worker-only, from "@assay/remediation/terraform".
