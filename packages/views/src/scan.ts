import { FAILING_HEADLINES } from "@assay/controls";
import { CATALOGUE, type TestMeta } from "./catalogue";
import { getControlMatrix, type TestStanding } from "./controls";

export type ScanLine = { id: string; /** What the check found: what holds, or what is wrong. */ text: string; status: TestStanding };
export type ConnectorScan = { kind: TestMeta["connector"]; ran: number; passing: number; failing: number; lines: ScanLine[] };

const KINDS = ["aws", "github", "google"] as const;

/** Every check by connector with its latest result, for watching the first scan arrive. */
export async function getScanProgress(orgId: string): Promise<ConnectorScan[]> {
  const standing = new Map((await getControlMatrix(orgId)).flatMap((c) => c.tests).map((t) => [t.id, t.status]));
  return KINDS.map((kind) => {
    const lines = [...CATALOGUE.values()]
      .filter((t) => t.connector === kind)
      .map((t): ScanLine => {
        const status = standing.get(t.id) ?? "not_run";
        return { id: t.id, status, text: status === "fail" ? (FAILING_HEADLINES[t.id] ?? t.title) : t.title };
      });
    const count = (status: TestStanding) => lines.filter((l) => l.status === status).length;
    return { kind, ran: lines.length - count("not_run"), passing: count("pass"), failing: count("fail"), lines };
  });
}
