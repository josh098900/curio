// The ID check on the local stack (S18), with its functions served and the simulated provider.
// Playwright answers for js.stripe.com with a stand-in for Stripe's window, which closes as
// submitted. The result then arrives as Stripe's would: signed events, sent by the same command
// developers use (`pnpm simulate:check`), after which the page hears of it on the person's private
// channel. No test reloads a page to see a result.
import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import {
  declare,
  expectSignedIn,
  newAddress,
  seriousIssues,
  signInWithCode,
} from "./support";

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });

/** Someone new, onboarded and on S18, and the secrets Stripe's window has been opened with. */
async function onVerify(page: Page) {
  const secrets: string[] = [];
  // The window stays open until the page is listening for the result: a real one is open for
  // minutes, and the page listens from the moment Start is pressed.
  const listening = new Promise<void>((resolve) =>
    page.on("websocket", (socket) =>
      socket.on("framereceived", ({ payload }) => {
        if (/"phx_reply",\{"status":"ok"/.test(String(payload))) resolve();
      }),
    ),
  );
  await page.exposeFunction("openedWith", async (secret: string) => {
    secrets.push(secret);
    await listening;
  });
  await page.context().route("https://js.stripe.com/**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `window.Stripe = () => ({
        verifyIdentity: async (secret) => { await window.openedWith(secret); return {}; },
      });`,
    }),
  );
  const address = newAddress();
  await signInWithCode(page, address);
  await expectSignedIn(page);
  await page.getByLabel("Display name").fill("Ana");
  await page.getByRole("button", { name: "Continue" }).click();
  await declare(page);
  await page.goto("/profile");
  await page.getByRole("link", { name: "Verify my ID" }).click();
  await expect(page).toHaveURL("/verify");
  await expect(heading(page, "Verify your ID")).toBeVisible();
  await expect(page.getByText(`Signed in as ${address}.`)).toBeVisible();
  return secrets;
}

/** Presses the button that starts a check, submits it in Stripe's window, and gives its session. */
async function submit(page: Page, secrets: string[], button: string) {
  const before = secrets.length;
  await page.getByRole("button", { name: button }).click();
  await expect(heading(page, "We're still checking your ID")).toBeVisible();
  expect(secrets).toHaveLength(before + 1);
  return secrets.at(-1)!.split("_secret_")[0];
}

/** Sends the events Stripe would for this session and outcome. */
async function finish(session: string, outcome: string) {
  await promisify(execFile)(
    "pnpm",
    ["--silent", "simulate:check", outcome, session],
    { cwd: path.join(__dirname, "../../..") },
  );
}

test("E2E-18 an expired document can be tried again, until a fourth start straight after three", async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  const secrets = await onVerify(page);
  await finish(await submit(page, secrets, "Start"), "document_expired");
  await expect(heading(page, "The document has expired")).toBeVisible();
  await expect(page.getByText("2 tries left")).toBeVisible();

  const retry = "Try again with another document";
  await finish(await submit(page, secrets, retry), "document_expired");
  await expect(page.getByText("1 try left")).toBeVisible();

  // Left open in another tab, which still offers the last try once this one has used it.
  const stale = await context.newPage();
  await stale.goto("/verify");
  await expect(stale.getByText("1 try left")).toBeVisible();

  await finish(await submit(page, secrets, retry), "document_expired");
  await expect(heading(page, "You've used your 3 tries")).toBeVisible();
  await expect(
    page.getByText("You can try again in about 8 hours."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: retry })).toBeHidden();

  // The fourth start is RATE_LIMITED, so the page reads the tries again.
  await stale.getByRole("button", { name: retry }).click();
  await expect(heading(stale, "You've used your 3 tries")).toBeVisible();
});

test("E2E-21 declining consent is final, and nothing offers a new check", async ({
  page,
}) => {
  const secrets = await onVerify(page);
  await finish(await submit(page, secrets, "Start"), "consent_declined");
  await expect(
    heading(page, "In-person features aren't available"),
  ).toBeVisible();
  await expect(page.getByText(/^You declined the ID check/)).toBeVisible();

  await page.reload();
  await expect(
    heading(page, "In-person features aren't available"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Start" })).toBeHidden();
  await page.goto("/profile");
  await expect(
    page.getByText("In-person features aren't available on this account."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Verify my ID" })).toBeHidden();
  await page.getByRole("link", { name: "See why" }).click();
  await expect(page.getByText(/^You declined the ID check/)).toBeVisible();
});

test("WEB-ACT-12 the camera reaches Stripe's window, inside Stripe's own frame, and no other site's", async ({
  page,
}) => {
  // Laid out as Stripe.js lays its window out: verify.stripe.com inside a js.stripe.com frame.
  const answers: Record<string, string> = {
    "https://js.stripe.com/window":
      '<iframe allow="camera" src="https://verify.stripe.com/start"></iframe>',
    "https://verify.stripe.com/start": "<p>Stripe's window</p>",
    "https://challenges.cloudflare.com/other": "<p>Another site</p>",
  };
  for (const [url, body] of Object.entries(answers))
    await page.route(url, (route) =>
      route.fulfill({ contentType: "text/html", body }),
    );
  await page.goto("/terms");
  await page.evaluate(() => {
    for (const src of [
      "https://js.stripe.com/window",
      "https://challenges.cloudflare.com/other",
    ]) {
      const frame = document.createElement("iframe");
      frame.allow = "camera";
      frame.src = src;
      document.body.append(frame);
    }
  });
  const mayUseTheCamera = async (url: string) => {
    await expect.poll(() => page.frame({ url }) !== null).toBe(true);
    return page.frame({ url })!.evaluate(() =>
      (
        document as Document & {
          featurePolicy: { allowsFeature(name: string): boolean };
        }
      ).featurePolicy.allowsFeature("camera"),
    );
  };
  expect(await mayUseTheCamera("https://js.stripe.com/window")).toBe(true);
  expect(await mayUseTheCamera("https://verify.stripe.com/start")).toBe(true);
  expect(await mayUseTheCamera("https://challenges.cloudflare.com/other")).toBe(
    false,
  );
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`NF-A11Y-01 axe finds no critical or serious issues on S18, through to verified (${colorScheme})`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ colorScheme });
    const secrets = await onVerify(page);
    const check = async (state: string) =>
      expect(await seriousIssues(page), state).toEqual([]);
    await check("before");
    const first = await submit(page, secrets, "Start");
    await check("checking");
    await finish(first, "document_expired");
    await expect(heading(page, "The document has expired")).toBeVisible();
    await check("retry");
    const second = await submit(
      page,
      secrets,
      "Try again with another document",
    );
    await finish(second, "verified");
    await expect(heading(page, "Your ID is verified")).toBeVisible();
    await expect(page.getByText("ID verified", { exact: true })).toBeVisible();
    await check("verified");
  });
}
