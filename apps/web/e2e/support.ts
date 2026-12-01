// What the journeys share: new addresses, and the local stack's inbox, where Auth's sign-in emails
// arrive (email in log mode, spec §14.6).
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

const INBOX = "http://127.0.0.1:54324/api/v1";

/**
 * The local stack's Auth address and publishable key, which the app was built with. The config
 * refuses to start unless the address is the local stack's.
 */
export const supabase = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
};

/** A new address for each journey, so each signs up its own person (test specification §1). */
export function newAddress() {
  return `e2e-${crypto.randomUUID()}@example.com`;
}

type Message = { ID: string };

async function messagesTo(address: string): Promise<Message[]> {
  const response = await fetch(
    `${INBOX}/search?query=${encodeURIComponent(`to:${address}`)}`,
  );
  return (await response.json()).messages ?? [];
}

/** How many sign-in emails an address has had, once any on their way have arrived. */
export async function emailsTo(address: string) {
  await new Promise((resolve) => setTimeout(resolve, 2_000));
  return (await messagesTo(address)).length;
}

/**
 * The code and link in the latest sign-in email to an address, waiting until it has had `count`,
 * so an earlier one isn't read in place of one still on its way.
 */
export async function signInEmail(address: string, count = 1) {
  let messages: Message[] = [];
  await expect
    .poll(async () => (messages = await messagesTo(address)).length, {
      timeout: 15_000,
    })
    .toBeGreaterThanOrEqual(count);
  const response = await fetch(`${INBOX}/message/${messages[0].ID}`);
  const { Text, HTML } = await response.json();
  return {
    code: /\b(\d{6})\b/.exec(Text)![1],
    link: /href="([^"]+)"/.exec(HTML)![1].replaceAll("&amp;", "&"),
  };
}

/** Fills in S02 and asks for a code, once Turnstile's test key has passed the check. */
export async function askForCode(
  page: Page,
  address: string,
  start = "/sign-in",
) {
  await page.goto(start);
  await page.getByLabel("Email address").fill(address);
  // Send code is disabled until the check gives a token, and click() waits for it.
  await page.getByRole("button", { name: "Send code" }).click();
}

/** Signed in as someone new: onboarding's first step, S07, which names the account. */
export async function expectSignedIn(page: Page) {
  await expect(page).toHaveURL("/onboarding");
  await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
}

/** axe's critical and serious issues on the page: the accessibility budget (spec §14.2, NFR-ACS-01). */
export async function seriousIssues(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter(({ impact }) => impact === "critical" || impact === "serious")
    .map(
      ({ id, nodes }) =>
        `${id}: ${nodes.map(({ target }) => target).join(", ")}`,
    );
}
