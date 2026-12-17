import type { VerifyErrorCode, VerifyResult } from "../types";
import type { AwsSts } from "./sts";

export const AWS_VERIFY_TIMEOUT_MS = 10_000;
/** TDD: 15-minute sessions. */
const SESSION_SECONDS = 900;

export type AwsTarget = { accountId: string; roleArn: string; externalId: string };

const REASONS: Record<VerifyErrorCode, (t: AwsTarget) => string> = {
  assume_denied: (t) =>
    `AWS refused access to account ${t.accountId}. Check that the Assay stack finished deploying there and that its ExternalId matches the one shown here.`,
  account_mismatch: (t) => `The role answered from a different account than ${t.accountId}. Check the account ID you entered.`,
  throttled: () => "AWS is rate-limiting requests right now. Wait a minute, then verify again.",
  timeout: () => "AWS didn't answer within 10 seconds. Try again.",
  assay_credentials: () => "Assay can't reach AWS right now. This is on our side; try again in a few minutes.",
  unknown: () => "AWS returned an unexpected error. Try again; if it keeps happening, contact support.",
};

/** SDK error names → our codes. Anything unlisted is `unknown`; raw AWS text never reaches the user. */
const BY_ERROR_NAME: Record<string, VerifyErrorCode> = {
  AccessDenied: "assume_denied",
  AccessDeniedException: "assume_denied",
  AbortError: "timeout",
  TimeoutError: "timeout",
  Throttling: "throttled",
  ThrottlingException: "throttled",
  CredentialsProviderError: "assay_credentials",
  ExpiredToken: "assay_credentials",
  ExpiredTokenException: "assay_credentials",
  InvalidClientTokenId: "assay_credentials",
};

/**
 * Assumes the customer's role with its external ID, then asks STS who we are.
 * Passing means the stack is deployed, the trust policy names us and the external ID matches.
 */
export async function verifyAws(target: AwsTarget, sts: AwsSts, timeoutMs = AWS_VERIFY_TIMEOUT_MS): Promise<VerifyResult> {
  const signal = AbortSignal.timeout(timeoutMs);
  const fail = (code: VerifyErrorCode): VerifyResult => ({ ok: false, code, reason: REASONS[code](target) });
  try {
    const credentials = await sts.assumeRole(
      { roleArn: target.roleArn, externalId: target.externalId, sessionName: "assay-verify", durationSeconds: SESSION_SECONDS },
      signal,
    );
    const account = await sts.callerAccount(credentials, signal);
    return account === target.accountId ? { ok: true } : fail("account_mismatch");
  } catch (error) {
    if (signal.aborted) return fail("timeout");
    const name = error instanceof Error ? error.name : "";
    return fail(BY_ERROR_NAME[name] ?? "unknown");
  }
}
