// @assay/remediation: fix requests, the post-model guardrails and the Terraform sandbox.
export { requestFix, type FixRequest } from "./request";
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
export { checkTerraform, TERRAFORM_VERSION, type TerraformCheck, type TerraformResult } from "./terraform";
