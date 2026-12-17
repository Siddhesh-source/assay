/** AWS kept throttling after the SDK's own retries. The job should retry later with backoff. */
export class AwsThrottledError extends Error {
  readonly retryable = true;
  constructor(operation: string, options?: { cause?: unknown }) {
    super(`AWS throttled ${operation}; try again later.`, options);
    this.name = "AwsThrottledError";
  }
}

const THROTTLING = new Set(["Throttling", "ThrottlingException", "TooManyRequestsException", "RequestLimitExceeded", "SlowDown"]);

export const errorName = (error: unknown): string => (error as { name?: string } | null)?.name ?? "";

/** Runs one AWS call; throttling becomes AwsThrottledError, `missing` error names become null. */
export async function read<T>(operation: string, call: () => Promise<T>, missing: string[] = []): Promise<T | null> {
  try {
    return await call();
  } catch (error) {
    if (missing.includes(errorName(error))) return null;
    if (THROTTLING.has(errorName(error))) throw new AwsThrottledError(operation, { cause: error });
    throw error;
  }
}
