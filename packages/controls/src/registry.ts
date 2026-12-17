import type { AwsSnapshot, GitHubSnapshot, GoogleSnapshot } from "@assay/connectors";
import { AWS_01 } from "./aws/aws-01-root-account";
import { AWS_02 } from "./aws/aws-02-console-mfa";
import { AWS_03 } from "./aws/aws-03-access-key-age";
import { AWS_04 } from "./aws/aws-04-rds-encryption";
import { AWS_05 } from "./aws/aws-05-s3-public-access-and-encryption";
import { AWS_06 } from "./aws/aws-06-cloudtrail";
import { AWS_07 } from "./aws/aws-07-guardduty";
import { AWS_08 } from "./aws/aws-08-rds-backups";
import { GH_01 } from "./github/gh-01-org-2fa";
import { GH_02 } from "./github/gh-02-branch-review";
import { GH_03 } from "./github/gh-03-force-push";
import { GH_04 } from "./github/gh-04-merged-pr-approvals";
import { GH_05 } from "./github/gh-05-dependabot";
import { GH_06 } from "./github/gh-06-secret-scanning";
import { GW_01 } from "./google/gw-01-2sv";
import { GW_02 } from "./google/gw-02-departed";
import { GW_03 } from "./google/gw-03-admin-count";
import { GW_04 } from "./google/gw-04-dormant";
import type { ControlTest } from "./types";

/** Every AWS test, in catalogue order. The registry is the source for the controls page. */
export const AWS_TESTS: readonly ControlTest<AwsSnapshot>[] = [AWS_01, AWS_02, AWS_03, AWS_04, AWS_05, AWS_06, AWS_07, AWS_08];

export const GITHUB_TESTS: readonly ControlTest<GitHubSnapshot>[] = [GH_01, GH_02, GH_03, GH_04, GH_05, GH_06];

export const GOOGLE_TESTS: readonly ControlTest<GoogleSnapshot>[] = [GW_01, GW_02, GW_03, GW_04];
