import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mkdir, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { OUTBOX_DIR } from "./env";

type Sent = { to: string; link?: string; sentAt: string };

/** Newest link of `kind` emailed to `to` at or after `since`, waiting up to 10 s for it. */
export async function emailedLink(to: string, kind: "/magic-link/" | "/invite/", since = 0): Promise<string> {
  let link = "";
  await expect
    .poll(
      async () => {
        const names = await readdir(OUTBOX_DIR).catch(() => [] as string[]);
        const mails = await Promise.all(names.map(async (n) => JSON.parse(await readFile(join(OUTBOX_DIR, n), "utf8")) as Sent));
        link =
          mails
            .filter((m) => m.to === to && m.link?.includes(kind) && Date.parse(m.sentAt) >= since)
            .sort((a, b) => a.sentAt.localeCompare(b.sentAt))
            .at(-1)?.link ?? "";
        return link;
      },
      { timeout: 10_000, message: `email with ${kind} to ${to}` },
    )
    .not.toBe("");
  return link;
}

/** Magic-link sign-in from the sign-in screen the page is already on. Follows the emailed link. */
export async function signInHere(page: Page, email: string) {
  await page.getByLabel("Work email").fill(email);
  const since = Date.now() - 1000;
  const sent = page.getByRole("heading", { name: "Check your inbox." });
  const limited = page.getByText("Too many attempts.");
  // The suite signs in many accounts from one IP, and the magic-link limit (5 per IP, reset after
  // 60 quiet seconds) is real in e2e. When it trips, wait the window out once instead of disabling it.
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(sent.or(limited)).toBeVisible();
  if (await limited.isVisible()) {
    // The wait is longer than a test's own budget: extend it rather than time out mid-wait.
    test.info().setTimeout(test.info().timeout + 70_000);
    await page.waitForTimeout(61_000);
    await page.getByRole("button", { name: "Email me a link" }).click();
  }
  await expect(sent).toBeVisible();
  await page.goto(await emailedLink(email, "/magic-link/", since));
}

export async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await signInHere(page, email);
}

// Screens for review, both themes (the OS preference drives the theme).
const SCREENS = join(import.meta.dirname, "..", "test-results", "screens");

export async function shoot(page: Page, name: string) {
  await mkdir(SCREENS, { recursive: true });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // Let colour transitions triggered by the theme switch finish before capturing.
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
    await page.screenshot({ path: join(SCREENS, `${name}-${scheme}.png`), fullPage: true });
  }
  await page.emulateMedia({ colorScheme: "light" });
}

/** WCAG 2.1 AA in light and dark (the OS preference drives the theme). */
export async function expectAccessible(page: Page, name: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    // Switching themes animates transition-colors; axe would measure contrast mid-fade.
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const summary = violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`);
    expect(summary, `${name} in ${colorScheme}`).toEqual([]);
  }
}

/** Nothing scrolls sideways; names what sticks out when something does. */
export async function expectNoSidewaysScroll(page: Page) {
  const wide = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= width) return [];
    return [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > width + 1).map((e) => `${e.tagName} ${String(e.getAttribute("class")).slice(0, 70)}`);
  });
  expect(wide).toEqual([]);
}
