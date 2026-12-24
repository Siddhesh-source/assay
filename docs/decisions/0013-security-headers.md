# 0013: A nonce-based CSP on every page, so no page is cached

Date: 2026-12-24 · Status: accepted · Ticket: T16

**Two places.** Headers that never change are in `next.config.ts` and reach every
response, build assets included. The Content-Security-Policy is built in `proxy.ts`
(Next 16's name for middleware), because each response needs a new nonce. Both read
from `apps/web/src/lib/security-headers.ts`.

**Scripts need the nonce.** `script-src` has no `unsafe-inline`, no other host and no
wildcard. If someone gets markup into a page, a script in it doesn't run.

**Every page renders per request.** A page built or cached ahead of time would give
all visitors the same nonce, which is as good as none. The root layout reads the
nonce, which makes every page dynamic. The public trust page caches its data instead.

**One exception: `style-src-attr 'unsafe-inline'`.** Rings, popovers and drawers set
sizes and positions with `style="…"`. Those attributes can't run code. `<style>`
elements still need the nonce, and `StyleNonce` hands it to the library that locks
scrolling behind a drawer.

**API responses get `default-src 'none'`.** They are data, never pages.

**HSTS `preload`** covers every subdomain for two years once a browser has seen it.
Before the first production deploy, make sure every subdomain of that domain can
serve https.

`e2e/security.spec.ts` checks the headers, that nonces never repeat, that an injected
script is refused, and that no page of the app trips the policy.
