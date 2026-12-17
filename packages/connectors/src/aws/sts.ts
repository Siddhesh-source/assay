import { AssumeRoleCommand, GetCallerIdentityCommand, STSClient } from "@aws-sdk/client-sts";

export type AwsCredentials = { accessKeyId: string; secretAccessKey: string; sessionToken: string };

/** The two STS calls verify needs. Injected so tests can enforce the external ID like AWS does. */
export type AwsSts = {
  assumeRole(
    input: { roleArn: string; externalId: string; sessionName: string; durationSeconds: number },
    signal: AbortSignal,
  ): Promise<AwsCredentials>;
  callerAccount(credentials: AwsCredentials, signal: AbortSignal): Promise<string>;
};

/** Real STS. Our own identity comes from the default credential chain (the worker role). */
export function createAwsSts(region: string): AwsSts {
  const ours = new STSClient({ region });
  return {
    async assumeRole(input, signal) {
      const { Credentials: c } = await ours.send(
        new AssumeRoleCommand({
          RoleArn: input.roleArn,
          ExternalId: input.externalId,
          RoleSessionName: input.sessionName,
          DurationSeconds: input.durationSeconds,
        }),
        { abortSignal: signal },
      );
      if (!c?.AccessKeyId || !c.SecretAccessKey || !c.SessionToken) throw new Error("AssumeRole returned no credentials");
      return { accessKeyId: c.AccessKeyId, secretAccessKey: c.SecretAccessKey, sessionToken: c.SessionToken };
    },
    async callerAccount(credentials, signal) {
      const theirs = new STSClient({ region, credentials });
      try {
        const { Account } = await theirs.send(new GetCallerIdentityCommand({}), { abortSignal: signal });
        return Account ?? "";
      } finally {
        theirs.destroy();
      }
    },
  };
}
