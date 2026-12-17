/** Result of a connection check. `reason` is one sentence a customer can act on; never raw provider text. */
export type VerifyResult = { ok: true } | { ok: false; code: VerifyErrorCode; reason: string };

export type VerifyErrorCode =
  | "assume_denied"
  | "account_mismatch"
  | "throttled"
  | "timeout"
  | "assay_credentials"
  | "unknown";
