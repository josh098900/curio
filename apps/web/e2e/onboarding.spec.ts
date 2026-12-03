// Onboarding and the profile on the local stack (T18): S07, S08, S30 and S32, signed up with a
// code from the local inbox.
import { expect, test, type Page } from "@playwright/test";
import {
  askForCode,
  expectSignedIn,
  newAddress,
  seriousIssues,
  signInEmail,
} from "./support";

/** A photo: one pixel, as a PNG. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

async function signInWithCode(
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

async function declare(page: Page) {
  await page.getByLabel("I'm 18 or over").check();
  await page.getByLabel("I accept the terms of use and privacy notice").check();
  await page.getByRole("button", { name: "Start exploring" }).click();
  await expect(
    page.getByRole("heading", { name: "Nothing on near you yet" }),
  ).toBeVisible();
}

test("E2E-01 signing up with an emailed code, then onboarding, lands on Discover, with 18+ and the terms required", async ({
  page,
  browser,
}) => {
  const address = newAddress();
  await signInWithCode(page, address);
  await expectSignedIn(page);
  await expect(page.getByText(`Signed in as ${address}.`)).toBeVisible();

  await page
    .getByLabel("Photo")
    .setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PNG });
  await page.getByLabel("Display name").fill("Ana");
  await page.getByLabel("Home country").selectOption({ label: "Portugal" });
  await page
    .getByLabel("Languages you speak")
    .selectOption({ label: "Portuguese" });
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page).toHaveURL("/onboarding/terms");
  await page.getByRole("button", { name: "Start exploring" }).click();
  await expect(page.getByText("Tick both boxes to continue.")).toBeVisible();
  await expect(page.getByText("Confirm you're 18 or over.")).toBeVisible();
  await declare(page);
  await expect(page).toHaveURL("/");

  await page.goto("/profile");
  await expect(page.getByRole("heading", { name: "Ana" })).toBeVisible();
  await expect(page.getByText("From Portugal")).toBeVisible();
  await expect(page.getByText("Speaks Portuguese")).toBeVisible();
  // The photo, read through /avatars/<id>/<name> with Ana's own session, after the browser drew it
  // again.
  const photo = page.locator('img[src^="/avatars/"]').last();
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1);

  // Someone else, once onboarded, sees it too: Storage's real download, as /avatars makes it.
  const other = await browser.newContext();
  const bo = await other.newPage();
  await signInWithCode(bo, newAddress());
  await expectSignedIn(bo);
  await bo.getByLabel("Display name").fill("Bo");
  await bo.getByRole("button", { name: "Continue" }).click();
  await declare(bo);
  const response = await bo.request.get((await photo.getAttribute("src"))!);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/jpeg");
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");

  // Ana replaces it on S32. The new photo goes into her other name, which saving makes current, and
  // then the old address serves Bo nothing.
  const first = (await photo.getAttribute("src"))!;
  await page.goto("/profile/edit");
  await page
    .getByLabel("Photo")
    .setInputFiles({ name: "new.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL("/profile");
  const second = (await photo.getAttribute("src"))!;
  expect(second).not.toBe(first);
  expect((await bo.request.get(second)).status()).toBe(200);
  expect((await bo.request.get(first)).status()).toBe(404);
  await other.close();
});

test("E2E-20 a session that stops working while a form is filled in goes to sign in, then back to the form", async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  const address = newAddress();
  await signInWithCode(page, address);
  await expectSignedIn(page);
  const firstCode = Date.now();
  await page.getByLabel("Display name").fill("Ana");

  // The session stops working: every part of its cookie becomes one Auth would never have made.
  const session = (await context.cookies()).filter(({ name }) =>
    /^sb-.+-auth-token(\.\d+)?$/.test(name),
  );
  expect(session.length).toBeGreaterThan(0);
  await context.addCookies(
    session.map((cookie) => ({
      ...cookie,
      value: "base64-bm90IGEgc2Vzc2lvbg",
    })),
  );
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page).toHaveURL("/signed-out?next=%2Fonboarding");
  await page.getByRole("link", { name: "Sign in again" }).click();
  await expect(page).toHaveURL("/sign-in?next=%2Fonboarding");

  // Auth sends an address one code every 60 seconds.
  await page.waitForTimeout(Math.max(0, firstCode + 61_000 - Date.now()));
  await signInWithCode(page, address, "/sign-in?next=%2Fonboarding", 2);
  await expect(page).toHaveURL("/onboarding");
  await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`NF-A11Y-01 axe finds no critical or serious issues on S07, S08, S30 and S32 (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await signInWithCode(page, newAddress());
    await expectSignedIn(page);
    expect(await seriousIssues(page), "S07").toEqual([]);

    await page.getByLabel("Display name").fill("Ana");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL("/onboarding/terms");
    expect(await seriousIssues(page), "S08").toEqual([]);
    await declare(page);

    await page.goto("/profile");
    await expect(page.getByRole("heading", { name: "Ana" })).toBeVisible();
    expect(await seriousIssues(page), "S30").toEqual([]);
    await page.goto("/profile/edit");
    await expect(page.getByLabel("Bio")).toBeVisible();
    expect(await seriousIssues(page), "S32").toEqual([]);
  });
}
