// Guards infra/customer/aws-role.yaml: an edit that widens the customer role must fail here.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

type Template = {
  Parameters: Record<string, { Type: string; MinLength?: number; AllowedPattern?: string }>;
  Resources: Record<string, { Type: string; Properties: Record<string, unknown> }>;
  Outputs: Record<string, unknown>;
};

const template = parse(
  readFileSync(new URL("../../../../infra/customer/aws-role.yaml", import.meta.url), "utf8"),
) as Template;

describe("customer AWS role template", () => {
  const resources = Object.values(template.Resources);

  it("creates exactly one resource: the AssayReadOnly role", () => {
    expect(resources).toHaveLength(1);
    expect(resources[0]?.Type).toBe("AWS::IAM::Role");
    expect(resources[0]?.Properties.RoleName).toBe("AssayReadOnly");
  });

  it("can only be assumed by our principal, and only with the external ID", () => {
    expect(resources[0]?.Properties.AssumeRolePolicyDocument).toEqual({
      Version: "2012-10-17",
      Statement: [
        {
          Effect: "Allow",
          Principal: { AWS: { Ref: "AssayPrincipalArn" } },
          Action: "sts:AssumeRole",
          Condition: { StringEquals: { "sts:ExternalId": { Ref: "ExternalId" } } },
        },
      ],
    });
  });

  it("grants read-only SecurityAudit and nothing else", () => {
    const props = resources[0]?.Properties ?? {};
    expect(props.ManagedPolicyArns).toEqual([{ "Fn::Sub": "arn:${AWS::Partition}:iam::aws:policy/SecurityAudit" }]);
    expect(props).not.toHaveProperty("Policies");
    expect(props.MaxSessionDuration).toBe(3600);
  });

  it("requires a long external ID and a role ARN for the principal", () => {
    expect(template.Parameters.ExternalId?.MinLength).toBeGreaterThanOrEqual(32);
    expect(new RegExp(`^${template.Parameters.AssayPrincipalArn?.AllowedPattern}$`).test("arn:aws:iam::123456789012:role/assay-worker")).toBe(true);
    expect(new RegExp(`^${template.Parameters.AssayPrincipalArn?.AllowedPattern}$`).test("*")).toBe(false);
  });

  it("outputs the role ARN", () => {
    expect(template.Outputs).toHaveProperty("RoleArn");
  });
});
