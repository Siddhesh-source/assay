import { createHash, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { assertNoSecrets, SecretInPromptError, shannonEntropy } from "./secrets";

// Built at runtime: no credential-shaped literal lives in the repo.
const fakes: [string, string][] = [
  ["a private key", `-----BEGIN ${"RSA "}PRIVATE KEY-----\nMIIE...`],
  ["an AWS access key", `key ${"AKIA"}${"Q".repeat(16)} here`],
  ["a GitHub token", `${"ghs"}_${"a1B2".repeat(9)}`],
  ["a Google token", `${"ya29"}.${"a-b_".repeat(8)}`],
  ["an API key", `${"gsk"}_${"Ab1".repeat(10)}`],
  // 40 distinct characters: entropy log2(40) ≈ 5.3, always over the bar. Random bytes sometimes weren't.
  ["a high-entropy secret", `"secret": "${[..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmn"].reverse().join("")}"`],
];

describe("assertNoSecrets", () => {
  it.each(fakes)("refuses %s, naming only the kind", (kind, text) => {
    try {
      assertNoSecrets(text);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(SecretInPromptError);
      expect((error as SecretInPromptError).kind).toBe(kind);
      expect((error as Error).message).not.toContain(text.slice(-12));
    }
  });

  it("lets through the identifiers observed data is full of", () => {
    const observed = JSON.stringify({
      arn: "arn:aws:iam::938509046486:role/assay-worker-readonly-production",
      userHash: createHash("sha256").update("x").digest("hex"),
      evidence: createHash("sha256").update("y").digest("hex"),
      runId: randomUUID(),
      repo: "acme-corp/payments-service-backend-monorepo",
      bucket: "acme-production-customer-uploads-eu-west-1",
      kmsKey: "arn:aws:kms:ap-south-1:938509046486:key/71a55084-3df5-442d-aefe-fc50a1c5ff8d",
    });
    expect(() => assertNoSecrets(observed)).not.toThrow();
  });

  it("scores hex at most 4 bits and varied base64 well above the bar", () => {
    expect(shannonEntropy(createHash("sha256").update("z").digest("hex"))).toBeLessThanOrEqual(4);
    expect(shannonEntropy("nmlkjihgfedcbaZYXWVUTSRQPONMLKJIHGFEDCBA")).toBeGreaterThan(4.5);
  });
});
