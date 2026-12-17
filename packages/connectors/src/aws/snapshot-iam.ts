import { GenerateCredentialReportCommand, GetCredentialReportCommand, type IAMClient } from "@aws-sdk/client-iam";
import { read } from "./errors";
import type { IamSnapshot } from "./snapshot-schema";

const ROOT = "<root_account>";

/** IAM credential report: generated on demand (AWS caches it for 4 hours), then parsed. */
export async function snapshotIam(iam: IAMClient, wait: (ms: number) => Promise<void>): Promise<IamSnapshot> {
  for (let attempt = 0; ; attempt++) {
    const generated = await read("iam:GenerateCredentialReport", () => iam.send(new GenerateCredentialReportCommand({})));
    if (generated?.State === "COMPLETE") break;
    if (attempt >= 20) throw new Error("The IAM credential report took too long to generate.");
    await wait(1500);
  }
  const report = await read("iam:GetCredentialReport", () => iam.send(new GetCredentialReportCommand({})));
  if (!report?.Content) throw new Error("The IAM credential report was empty.");
  return parseCredentialReport(Buffer.from(report.Content).toString("utf8"));
}

/** The report is CSV with no quoted fields; "N/A" and "not_supported" mean no value. */
export function parseCredentialReport(csv: string): IamSnapshot {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  const columns = (header ?? "").split(",");
  const rows = lines.map((line) => {
    const values = line.split(",");
    return (column: string) => values[columns.indexOf(column)] ?? "";
  });
  const date = (v: string) => (v && v !== "N/A" && v !== "not_supported" ? new Date(v).toISOString() : null);

  const root = rows.find((get) => get("user") === ROOT);
  if (!root) throw new Error("The IAM credential report has no root account row.");
  return {
    root: {
      mfaActive: root("mfa_active") === "true",
      activeAccessKeys: [root("access_key_1_active"), root("access_key_2_active")].filter((v) => v === "true").length,
    },
    users: rows
      .filter((get) => get("user") !== ROOT)
      .map((get) => ({
        name: get("user"),
        arn: get("arn"),
        consoleAccess: get("password_enabled") === "true",
        mfaActive: get("mfa_active") === "true",
        accessKeys: ([1, 2] as const).map((slot) => ({
          slot,
          active: get(`access_key_${slot}_active`) === "true",
          lastRotated: date(get(`access_key_${slot}_last_rotated`)),
        })),
      })),
  };
}
