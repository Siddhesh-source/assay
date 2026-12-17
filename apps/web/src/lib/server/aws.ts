import { awsStackLink, createAwsSts, type AwsSts, type IntegrationView } from "@assay/connectors";
import { env } from "./env";

const store = globalThis as { __assayAwsSts?: AwsSts };

/** STS as our worker role; a fake only in the e2e run (env refuses it otherwise). */
export function getAwsSts(): AwsSts {
  store.__assayAwsSts ??= env().ASSAY_AWS_FAKE === "1" ? fakeSts : createAwsSts(env().ASSAY_AWS_REGION);
  return store.__assayAwsSts;
}

/** The quick-create link, or null when this server has no template URL or principal configured. */
export function stackLinkFor(integration: IntegrationView): string | null {
  const { ASSAY_AWS_TEMPLATE_URL: templateUrl, ASSAY_AWS_PRINCIPAL_ARN: principalArn, ASSAY_AWS_REGION: region } = env();
  if (integration.kind !== "aws" || !integration.externalId || !templateUrl || !principalArn) return null;
  return awsStackLink(integration.externalId, { templateUrl, principalArn, region });
}

/** e2e: account 999999999999 behaves as "stack not deployed"; every other account verifies. */
const fakeSts: AwsSts = {
  async assumeRole(input) {
    if (input.roleArn.includes(":999999999999:")) throw Object.assign(new Error("denied"), { name: "AccessDenied" });
    return { accessKeyId: "fake", secretAccessKey: "fake", sessionToken: input.roleArn };
  },
  async callerAccount(credentials) {
    return credentials.sessionToken.split(":")[4] ?? "";
  },
};
