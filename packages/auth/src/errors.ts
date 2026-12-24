export const ERROR_STATUS = {
  unauthenticated: 401,
  reauth_required: 401,
  forbidden: 403,
  invite_email_mismatch: 403,
  not_found: 404,
  invite_invalid: 404,
  invalid_input: 400,
  too_large: 413,
  expiry_required: 400,
  expiry_invalid: 400,
  slug_taken: 409,
  already_member: 409,
  last_owner: 409,
  integration_claimed: 409,
  integration_unverified: 409,
  finding_closed: 409,
  not_fixable: 409,
  fix_not_open: 409,
  version_conflict: 409,
  policy_not_ready: 409,
  email_not_sent: 502,
  questionnaire_not_ready: 409,
  rate_limited: 429,
  invite_used: 410,
  invite_expired: 410,
  internal: 500,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

/** An expected failure with a stable code and a plain-words message (TDD error format). */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = ERROR_STATUS[code];
  }
}
