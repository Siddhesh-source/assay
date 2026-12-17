// docs/tdd.md "Control test engine": a test is a pure function from a snapshot to per-resource
// results. No network, no clock (use the snapshot's takenAt), no model.

export type Severity = "critical" | "high" | "medium" | "low";

export interface ResourceResult {
  /** 'arn:aws:s3:::acme-logs', 'acme/api', 'user:9f2c…' */
  resourceRef: string;
  status: "pass" | "fail" | "not_applicable";
  /** Exactly the fields the decision used. */
  observed: Record<string, unknown>;
  /** One sentence, written for an engineer. */
  reason: string;
}

export interface ControlTest<S> {
  id: string;
  /** Bump on any logic change; old runs keep their version. */
  version: number;
  title: string;
  criteria: string[];
  severity: Severity;
  connector: "aws" | "github" | "google";
  /** A remediation template exists. */
  fixable: boolean;
  run(snapshot: S): ResourceResult[];
}

/** One test run's status: fail if anything failed, pass if anything passed, else not applicable. */
export function overallStatus(results: ResourceResult[]): "pass" | "fail" | "not_applicable" {
  if (results.some((r) => r.status === "fail")) return "fail";
  if (results.some((r) => r.status === "pass")) return "pass";
  return "not_applicable";
}
