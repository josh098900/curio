// What the journeys share: new addresses, and the local stack's inbox, where Auth's sign-in emails
// arrive (email in log mode).
import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";

const INBOX = "http://127.0.0.1:54324/api/v1";

/**
 * The local stack's Auth address and publishable key, which the app was built with. The config
 * refuses to start unless the address is the local stack's.
 */
export const supabase = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
};

/** A phone, with what Safari leaves of a recent iPhone's screen. */
export const PHONE = {
  viewport: { width: 393, height: 660 },
  hasTouch: true,
  isMobile: true,
};

/** A new address for each journey, so each signs up its own person. */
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

/** Signs in with the code from the latest of `emails` sign-in emails. */
export async function signInWithCode(
  page: Page,
  address: string,
  start?: string,
  emails = 1,
) {
  await askForCode(page, address, start);
  const { code } = await signInEmail(address, emails);
  await page.getByLabel("Code").fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Finishes S08, onboarding's last step, which lands on Discover. */
export async function declare(page: Page) {
  await page.getByLabel("I'm 18 or over").check();
  await page.getByLabel("I accept the terms of use and privacy notice").check();
  await page.getByRole("button", { name: "Start exploring" }).click();
  await expect(heading(page, "Discover")).toBeVisible();
}

/** Signed in as someone new: onboarding's first step, S07, which names the account. */
export async function expectSignedIn(page: Page) {
  await expect(page).toHaveURL("/onboarding");
  await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
}

/** Signs up someone new and takes them through onboarding to Discover. Gives their address. */
export async function onboard(page: Page, name: string) {
  const address = newAddress();
  await signInWithCode(page, address);
  await expectSignedIn(page);
  await page.getByLabel("Display name").fill(name);
  await page.getByRole("button", { name: "Continue" }).click();
  await declare(page);
  return address;
}

/** The signed-in person's id and access token, from their session cookie. */
export async function sessionOf(page: Page) {
  const cookies = await page.context().cookies();
  const session = cookies
    .filter(({ name }) => /-auth-token(\.\d+)?$/.test(name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ value }) => value)
    .join("")
    .slice("base64-".length);
  const { access_token, user } = JSON.parse(
    Buffer.from(session, "base64url").toString(),
  );
  return { userId: user.id as string, accessToken: access_token as string };
}

/** The page's own heading. */
export const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });

/** Tomorrow at a time of day, as a datetime-local input takes it. */
export function tomorrowAt(time: string) {
  const day = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return `${day.toISOString().slice(0, 10)}T${time}`;
}

/** Presses Tab until a control has the focus, as someone without a mouse would. */
export async function tabTo(page: Page, control: Locator) {
  await expect(async () => {
    await page.keyboard.press("Tab");
    await expect(control).toBeFocused({ timeout: 50 });
  }).toPass({ intervals: [0] });
}

/** The CSP's refusals from here on, by directive. Call it before the page is opened. */
export async function cspViolations(page: Page) {
  const violations: string[] = [];
  await page.exposeFunction("cspViolation", (directive: string) =>
    violations.push(directive),
  );
  await page.addInitScript(() =>
    addEventListener("securitypolicyviolation", (event) =>
      (window as unknown as { cspViolation(d: string): void }).cspViolation(
        event.violatedDirective,
      ),
    ),
  );
  return violations;
}

/** What Curio and the services it loads keep in the browser, cookies apart. */
export const storedIn = (page: Page) =>
  page.evaluate(async () => [
    ...Object.keys(localStorage),
    ...Object.keys(sessionStorage),
    ...(await indexedDB.databases()).map(({ name }) => `indexedDB ${name}`),
    ...(await caches.keys()).map((name) => `cache ${name}`),
  ]);

/** axe's critical and serious issues on the page: the accessibility budget (NFR-ACS-01). */
export async function seriousIssues(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter(({ impact }) => impact === "critical" || impact === "serious")
    .map(
      ({ id, nodes }) =>
        `${id}: ${nodes.map(({ target }) => target).join(", ")}`,
    );
}
