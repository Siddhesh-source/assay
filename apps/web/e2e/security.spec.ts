import { expect, test, type Page } from "@playwright/test";
import { shoot, signIn, signInHere } from "./helpers";

const run = Date.now().toString(36);
const slug = `sec-${run}`;
const write = { headers: { "x-assay-request": "1" } };

const nonceOf = (csp: string | undefined) => /'nonce-([^']+)'/.exec(csp ?? "")?.[1];

/** Collects everything the browser blocks on this page's behalf. */
async function watchCsp(page: Page): Promise<() => Promise<string[]>> {
  const seen: string[] = [];
  await page.exposeFunction("cspBlocked", (what: string) => void seen.push(what));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      (window as unknown as { cspBlocked: (s: string) => void }).cspBlocked(`${location.pathname}: ${e.effectiveDirective} ${e.blockedURI} ${e.sample}`);
    });
  });
  return async () => {
    await page.waitForLoadState("networkidle").catch(() => undefined); // the live stream may keep it busy
    return seen;
  };
}

test("every response carries the security headers", async ({ request }) => {
  for (const path of ["/", "/sign-in", "/design", "/trust/nobody", "/no/such/page", "/api/v1/orgs/none/findings", "/api/auth/get-session"]) {
    const headers = (await request.get(path)).headers();
    expect(headers["strict-transport-security"], path).toBe("max-age=63072000; includeSubDomains; preload");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"], path).toContain("camera=(), microphone=(), geolocation=()");
    expect(headers["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(headers["x-powered-by"], path).toBeUndefined();
  }
});

test("a nonce is never served twice, on public pages included", async ({ request }) => {
  for (const path of ["/", "/sign-in", "/design", "/trust/nobody"]) {
    const views = await Promise.all([request.get(path), request.get(path)]);
    const nonces = views.map((v) => nonceOf(v.headers()["content-security-policy"]));
    expect(nonces[0], path).toBeTruthy();
    expect(nonces[0], path).not.toBe(nonces[1]);
    // Every script in the page carries that response's own nonce.
    const scripts = (await views[0]!.text()).match(/<script\b[^>]*>/g) ?? [];
    expect(scripts.length, path).toBeGreaterThan(0);
    for (const tag of scripts) expect(tag, path).toContain(`nonce="${nonces[0]}"`);
  }
});

test("an injected script does not run", async ({ page }) => {
  const blocked = await watchCsp(page);
  await page.goto("/sign-in");
  await page.evaluate(() => {
    const host = document.createElement("div");
    host.innerHTML = '<img src="data:," onerror="window.pwned = 1">';
    document.body.append(host);
    document.body.insertAdjacentHTML("beforeend", '<iframe srcdoc="<script>parent.pwned = 1</script>"></iframe>');
  });
  await expect.poll(async () => (await blocked()).join("\n")).toContain("script-src-attr");
  expect(await page.evaluate(() => (window as unknown as { pwned?: number }).pwned)).toBeUndefined();
});

test("no page of the app needs anything the policy blocks", async ({ page }) => {
  const blocked = await watchCsp(page);
  await signIn(page, `sec-${run}@example.com`);
  await page.request.post("/api/v1/orgs", { ...write, data: { name: `Sec ${run}`, slug } });
  for (const path of ["overview", "findings", "evidence", "policies", "questionnaires", "settings/members", "settings/integrations", "settings/trust"]) {
    await page.goto(`/${slug}/${path}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  // Dialogs and drawers lock scrolling with a <style> element: it must carry the nonce.
  await page.goto("/design");
  const opener = page.getByRole("button", { name: /open finding/i }).first();
  await opener.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).overflow)).toBe("hidden");
  expect(await blocked()).toEqual([]);
  await shoot(page, "security-dialog");
});

test("the health check answers strangers with a status and nothing else", async ({ request }) => {
  const response = await request.get("/api/health");
  expect([response.status(), await response.json()]).toEqual([200, { status: "ok" }]);
});

test("a sign-in link can't send someone to another site", async ({ page }) => {
  await page.goto(`/sign-in?next=${encodeURIComponent("/\t/evil.example")}`);
  await signInHere(page, `sec-next-${run}@example.com`);
  expect(new URL(page.url()).hostname).toBe("localhost");
});
