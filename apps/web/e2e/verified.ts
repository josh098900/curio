// The ID check, for the journeys about it and those that need someone who has passed it. Playwright
// answers for js.stripe.com with a stand-in for Stripe's window, which closes as submitted. The
// result then arrives as Stripe's would: signed events, sent by the same command developers use
// (`pnpm simulate:check`), after which the page hears of it on the person's private channel.
import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { expect, type Page } from "@playwright/test";
import {
  declare,
  expectSignedIn,
  heading,
  newAddress,
  signInWithCode,
} from "./support";

/** Someone new, onboarded and on S18, and the secrets Stripe's window has been opened with. */
export async function onVerify(page: Page) {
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
export async function submitCheck(
  page: Page,
  secrets: string[],
  button: string,
) {
  const before = secrets.length;
  await page.getByRole("button", { name: button }).click();
  await expect(heading(page, "We're still checking your ID")).toBeVisible();
  expect(secrets).toHaveLength(before + 1);
  return secrets.at(-1)!.split("_secret_")[0];
}

/** Sends the events Stripe would for this session and outcome. */
export async function finishCheck(session: string, outcome: string) {
  await promisify(execFile)(
    "pnpm",
    ["--silent", "simulate:check", outcome, session],
    { cwd: path.join(__dirname, "../../..") },
  );
}

/** A whole check, from the button that starts it to its outcome. */
export async function takeCheck(
  page: Page,
  secrets: string[],
  button: string,
  outcome: string,
) {
  await finishCheck(await submitCheck(page, secrets, button), outcome);
}

/** Someone new who has passed the ID check. */
export async function becomeVerified(page: Page) {
  const secrets = await onVerify(page);
  await takeCheck(page, secrets, "Start", "verified");
  await expect(heading(page, "Your ID is verified")).toBeVisible();
}
