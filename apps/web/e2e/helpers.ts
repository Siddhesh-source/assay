import { expect, type Page } from "@playwright/test";
import { readdir, readFile } from "node:fs/promises";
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
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox." })).toBeVisible();
  await page.goto(await emailedLink(email, "/magic-link/", since));
}

export async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await signInHere(page, email);
}
