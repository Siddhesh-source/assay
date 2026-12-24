# Setting up AWS

> **Next phase.** The code and its tests are done, but Assay has not yet read a
> real AWS account. Until someone follows this guide end to end, treat it as
> untested. Everything AWS in the screenshots is made-up data.

Assay never holds a customer's AWS keys. The customer creates a read-only role,
and Assay borrows it for 15 minutes at a time.

```mermaid
sequenceDiagram
    participant O as Owner
    participant A as Assay
    participant C as Customer's AWS
    O->>A: Enters the account ID
    A-->>O: External ID and a Launch stack link
    O->>C: Creates the AssayReadOnly role
    O->>A: Verify connection
    A->>C: AssumeRole with the external ID
    C-->>A: 15-minute session
    A->>C: Which account is this?
    A->>C: First scan: reads settings only
```

## Once per Assay deployment

1. **Create Assay's own role** in Assay's AWS account, for example
   `assay-worker`. The web app uses it to verify a connection and the worker uses
   it to scan. For this connector it needs one permission:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": "sts:AssumeRole",
         "Resource": "arn:aws:iam::*:role/AssayReadOnly"
       }
     ]
   }
   ```

2. **Publish the customer template.** Upload `infra/customer/aws-role.yaml` to an
   S3 bucket. CloudFormation's link only accepts an S3 address. Customers must be
   able to read the file, and only your deploy should be able to change it:
   whoever can edit it decides what customers grant.

3. **Configure Assay.** Keep credentials out of the repository.

   | Variable | Where | Value |
   | --- | --- | --- |
   | `ASSAY_AWS_PRINCIPAL_ARN` | web | The ARN of the role from step 1 |
   | `ASSAY_AWS_TEMPLATE_URL` | web | The S3 URL from step 2 |
   | `ASSAY_AWS_REGION` | web, worker | Region for STS; `us-east-1` by default |

   Both apps find the role through AWS's default credential chain: an attached
   role in production, `AWS_PROFILE=assay-worker` on a laptop.

## Once per customer

An owner or admin does this from the setup page or **Integrations**.

1. Enter the 12-digit account ID and press **Continue**.
2. Press **Launch stack in AWS**, signed in to that account. Tick the IAM
   acknowledgement and create the stack. It takes about a minute.
3. Back in Assay, press **Verify connection**. The first scan starts by itself.

![Connecting an AWS account](../../screenshots/light/04-connect-aws.png)

## What the customer grants

The stack creates one role, `AssayReadOnly`, and nothing else.

- **What it can do:** AWS's own `SecurityAudit` policy, which reads configuration.
- **Who can use it:** only Assay's role, and only with that connection's external
  ID. The ID is 32 random bytes and is different for every connection, so nobody
  can point Assay at an account they don't own
  ([0005](../decisions/0005-aws-connect.md)).
- **How to end it:** delete the stack. Access stops at once, apart from a session
  already open, which lasts 15 minutes at most.

## What Assay reads

| Service | What | Tests |
| --- | --- | --- |
| IAM | The credential report: MFA, passwords, key ages | AWS-01, 02, 03 |
| RDS | Encryption and backup retention, every enabled region | AWS-04, 08 |
| S3 | Public access block and default encryption; never objects | AWS-05 |
| CloudTrail | Trails and whether they are logging | AWS-06 |
| GuardDuty | Detectors, every enabled region | AWS-07 |

If a region refuses Assay, for example because of a service control policy, the
scan carries on and records the refusal.

## If it doesn't connect

| Assay says | Do this |
| --- | --- |
| AWS refused access | Check the stack finished, in the right account, with the external ID shown in Assay |
| The role answered from a different account | Check the account ID |
| AWS didn't answer, or is rate-limiting | Wait a minute and verify again |
| Assay can't reach AWS right now | Assay's own credentials are missing or expired: check the role from the first section |

## Before calling this phase done

- [ ] Connect a real account with this guide alone.
- [ ] Check a wrong external ID is refused by real AWS, not only by the test double.
- [ ] Compare one full scan with what the AWS console shows.
- [ ] Delete the stack and see the next scan report it.
