# Setting up Slack alerts

## Once per Assay deployment

| Variable | Where | Value |
| --- | --- | --- |
| `ASSAY_KMS_KEY_ID`, `ASSAY_KMS_REGION` | web, worker | The key that seals the webhook ([0007](../decisions/0007-secrets.md)) |
| `ASSAY_APP_URL` | worker | Where people open Assay, for the links in messages. Unset: no links |

## Once per customer

An owner or admin does this from **Settings → Integrations → Slack**.

1. In Slack, add the **Incoming Webhooks** app and pick the channel.
2. Copy the webhook URL into Assay, name the channel and pick a time zone.
3. Save. A test message arrives within a minute, and the status turns to
   **Connected**. **Reconnect needed** means Slack refused the webhook: create a
   new one and save it.

What gets posted, and why it is a webhook: [0010](../decisions/0010-slack-alerts.md).
