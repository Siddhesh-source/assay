# 0011: The public trust page shows only what an org switched on

Date: 2026-12-23 · Status: accepted · Ticket: T14

**Off by default.** Every part is off until an owner or admin switches it on, and
nothing is served until the page is published. An unpublished page and an org that
doesn't exist give the same 404.

**Filtered on the server.** `getPublicTrust` in `packages/trust` returns null for
a part that is off, so the page never receives data it shouldn't show.

**Passing checks are named; failing ones are counted.** "7 of 9 checks passing"
is honest about the gap. Naming the two would give an attacker a target list. No
resource, account or finding is ever shown.

**Cached for 60 seconds.** The page's data is cached, for the TDD's one-second
target. The page itself is rendered for each visit, because a cached page would
repeat its CSP nonce (decision 0013). Saving the settings drops the cached data
on the server that handled it. With several web servers, the others can serve
the old page for up to a minute, including after it is unpublished.

**Report requests** are the only public write.

- `defineRoute` takes `roles: "public"` for it, and `routes.test.ts` pins the list
  of public routes to this one.
- Limits: one request a day per address, 20 an hour per org, and a hidden field
  for bots. A repeat gets the same answer as a first request.
- The buyer's address and message stay in Assay; Slack gets the name and company.
- Sending the report is up to the org. Gated downloads are not part of T14.
