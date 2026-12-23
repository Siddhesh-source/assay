# 0010: Slack alerts go through one sealed incoming webhook

Date: 2026-12-23 · Status: accepted · Ticket: T14

**The write.** `CLAUDE.md` says the only write to a customer system is a pull
request a person approved. The TDD and scope also ask for Slack alerts, "alerts
and nudges only". So this is the second write, and it is narrow: Assay can post
text to one channel the customer picked, and can read nothing.

**An incoming webhook, not a Slack app.** The customer creates it in their own
workspace and pastes the URL.

- No OAuth client, scopes or app review, and the webhook can do exactly one
  thing.
- Nudges are a count in that channel. Direct messages to each person would need
  an app that can read the member list.

**The URL is the credential.**

- It is sealed like any customer token (0007). The encryption context's
  `integrationId` is the `slack_channels` row id, and every save makes a new id.
- It is never shown again, logged, put in an error or written to the audit log.
- Only `https://hooks.slack.com/services/…` is accepted, and redirects are
  refused, so the server can't be pointed at another address.

**What is sent.**

| Message | When |
| --- | --- |
| Test message | A channel is saved |
| Drift | A run opened, reopened or resolved findings |
| Digest | Monday 09:00 in the channel's time zone: open findings, and how many people still have a policy to accept |
| Chain head | After each daily head is published |
| Report request | A buyer asks through the trust page: name and company only |

**Failure.** 403, 404 and 410 mean the webhook is gone: the channel is marked
and nothing more is sent until a person saves a new one. Anything else is
retried by the queue. Delivery is at least once, so a retry can repeat a message.
`last_digest_on` is claimed in the transaction that queues the digest, so
overlapping sweeps send one.
