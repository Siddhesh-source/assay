import type { AwsSnapshot } from "@assay/connectors";
import { AWS_01 } from "./aws/aws-01-root-account";
import { AWS_02 } from "./aws/aws-02-console-mfa";
import { AWS_03 } from "./aws/aws-03-access-key-age";
import { AWS_04 } from "./aws/aws-04-rds-encryption";
import { AWS_05 } from "./aws/aws-05-s3-public-access-and-encryption";
import { AWS_06 } from "./aws/aws-06-cloudtrail";
import { AWS_07 } from "./aws/aws-07-guardduty";
import { AWS_08 } from "./aws/aws-08-rds-backups";
import type { ControlTest } from "./types";

/** Every AWS test, in catalogue order. The registry is the source for the controls page. */
export const AWS_TESTS: readonly ControlTest<AwsSnapshot>[] = [AWS_01, AWS_02, AWS_03, AWS_04, AWS_05, AWS_06, AWS_07, AWS_08];
