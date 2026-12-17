import { describe, expect, it } from "vitest";
import type { AwsCredentials, AwsSts } from "./sts";
import { verifyAws, type AwsTarget } from "./verify";

const target: AwsTarget = {
  accountId: "123456789012",
  roleArn: "arn:aws:iam::123456789012:role/AssayReadOnly",
  externalId: "a".repeat(64),
};
const creds: AwsCredentials = { accessKeyId: "AKIA", secretAccessKey: "s", sessionToken: "t" };

const awsError = (name: string, message = `raw AWS text for ${name}`) => Object.assign(new Error(message), { name });

/** Behaves like STS for one deployed role: AssumeRole succeeds only with the matching external ID. */
function fakeSts(role: { arn: string; externalId: string; account: string }): AwsSts & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    calls,
    async assumeRole(input) {
      calls.push(input);
      if (input.roleArn !== role.arn || input.externalId !== role.externalId) throw awsError("AccessDenied");
      return creds;
    },
    async callerAccount() {
      return role.account;
    },
  };
}

describe("verifyAws", () => {
  it("passes when the role trusts us with this external ID", async () => {
    const sts = fakeSts({ arn: target.roleArn, externalId: target.externalId, account: target.accountId });
    expect(await verifyAws(target, sts)).toEqual({ ok: true });
    expect(sts.calls).toEqual([
      { roleArn: target.roleArn, externalId: target.externalId, sessionName: "assay-verify", durationSeconds: 900 },
    ]);
  });

  it("is refused with another org's external ID (confused deputy)", async () => {
    const sts = fakeSts({ arn: target.roleArn, externalId: "b".repeat(64), account: target.accountId });
    const result = await verifyAws(target, sts);
    expect(result).toMatchObject({ ok: false, code: "assume_denied" });
    expect(JSON.stringify(result)).not.toContain("raw AWS text");
  });

  it("fails when the role lives in a different account", async () => {
    const sts = fakeSts({ arn: target.roleArn, externalId: target.externalId, account: "999999999999" });
    expect(await verifyAws(target, sts)).toMatchObject({ ok: false, code: "account_mismatch" });
  });

  it.each([
    ["Throttling", "throttled"],
    ["CredentialsProviderError", "assay_credentials"],
    ["ExpiredToken", "assay_credentials"],
    ["SomethingNew", "unknown"],
  ])("maps %s to %s without leaking AWS text", async (name, code) => {
    const sts: AwsSts = {
      assumeRole: async () => {
        throw awsError(name);
      },
      callerAccount: async () => target.accountId,
    };
    const result = await verifyAws(target, sts);
    expect(result).toMatchObject({ ok: false, code });
    expect(JSON.stringify(result)).not.toContain("raw AWS text");
  });

  it("gives up after the timeout", async () => {
    const hang: AwsSts = {
      assumeRole: (_input, signal) =>
        new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(awsError("AbortError")))),
      callerAccount: async () => target.accountId,
    };
    expect(await verifyAws(target, hang, 50)).toMatchObject({ ok: false, code: "timeout" });
  });
});
