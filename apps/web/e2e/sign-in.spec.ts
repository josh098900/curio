// Signing in by email on the local stack (ADR-010): the real Auth, Turnstile's test keys, and the
// sign-in emails read from the local inbox.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  askForCode,
  emailsTo,
  expectSignedIn,
  newAddress,
  signInEmail,
  supabase,
} from "./support";

test("E2E-02 a sign-in link opened by an email scanner first, then by the person, still signs them in", async ({
  page,
  request,
}) => {
  const address = newAddress();
  await askForCode(page, address);
  await expect(
    page.getByRole("heading", { name: "Enter your code" }),
  ).toBeVisible();
  const { link } = await signInEmail(address);

  // A scanner fetches the link without pressing anything.
  expect((await request.get(link)).ok()).toBe(true);

  await page.goto(link);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expectSignedIn(page);
});

test("WEB-ACT-07 S04 signs the person in without JavaScript, and the used link then says so (WEB-ACT-08)", async ({
  page,
  browser,
}) => {
  const address = newAddress();
  await askForCode(page, address);
  const { link } = await signInEmail(address);

  const context = await browser.newContext({ javaScriptEnabled: false });
  const noScript = await context.newPage();
  await noScript.goto(link);
  await noScript.getByRole("button", { name: "Sign in" }).click();
  await expectSignedIn(noScript);

  await noScript.goto(link);
  await noScript.getByRole("button", { name: "Sign in" }).click();
  await expect(
    noScript.getByRole("heading", {
      name: "This link has expired or been used",
    }),
  ).toBeVisible();
  await context.close();
});

test("WEB-ACT-09 signing in with the emailed code goes back to the path on Curio the person came from", async ({
  page,
}) => {
  const address = newAddress();
  await askForCode(page, address, "/sign-in?next=%2F%3Ffrom%3Demail");
  const { code } = await signInEmail(address);
  await page.getByLabel("Code").fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/?from=email");
});

test("WEB-ACT-13 a code request whose CAPTCHA fails is refused, and no email is sent", async ({
  request,
}) => {
  const address = newAddress();
  const response = await request.post(`${supabase.url}/auth/v1/otp`, {
    headers: { apikey: supabase.key },
    data: { email: address, create_user: true },
  });
  expect(response.status()).toBe(400);
  expect((await response.json()).error_code).toBe("captcha_failed");
  expect(await emailsTo(address)).toBe(0);
});

test("WEB-ACT-13 a second code for the same address within 60 seconds is refused with a plain message, and no second email is sent", async ({
  page,
}) => {
  const address = newAddress();
  await askForCode(page, address);
  await signInEmail(address);
  await page.getByRole("button", { name: "Use a different email" }).click();
  await askForCode(page, address);
  // Next's own route announcer is an alert too, an empty one.
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Please wait a moment and try again" }),
  ).toBeVisible();
  expect(await emailsTo(address)).toBe(1);
});

test("WEB-ACT-14 a server action posted with another site's Origin is refused, leaving the link's token unused", async ({
  page,
  request,
}) => {
  const address = newAddress();
  await askForCode(page, address);
  const { link } = await signInEmail(address);

  // S04's form, as another site would forge it: every field it holds, the action and the token
  // among them, posted to Curio.
  const html = await (await request.get(link)).text();
  const fields = Object.fromEntries(
    [
      ...html.matchAll(
        /<input type="hidden" name="([^"]+)"(?: value="([^"]*)")?\/>/g,
      ),
    ].map(([, name, value = ""]) => [name, value.replaceAll("&quot;", '"')]),
  );
  const post = (origin: string) =>
    request.post(link, {
      headers: { Origin: origin },
      multipart: fields,
      maxRedirects: 0,
    });
  const forged = await post("https://evil.example");
  expect(forged.status()).toBeGreaterThanOrEqual(400);
  expect(forged.headers()["set-cookie"] ?? "").not.toContain("auth-token=");

  // The same fields from Curio itself sign in, so they made a working form, only the Origin was
  // refused, and the token was still unused.
  const genuine = await post(new URL(link).origin);
  expect(genuine.headers()["set-cookie"] ?? "").toContain("auth-token=");
});

test("DB-SCH-10 a password given through Auth's signup never signs anyone in", async ({
  request,
}) => {
  const address = newAddress();
  const password = "correct horse battery staple";
  const auth = (path: string, data: object) =>
    request.post(`${supabase.url}/auth/v1/${path}`, {
      headers: { apikey: supabase.key },
      data: {
        ...data,
        gotrue_meta_security: { captcha_token: "XXXX.DUMMY.TOKEN.XXXX" },
      },
    });
  expect((await auth("signup", { email: address, password })).ok()).toBe(true);
  // Confirmed by the emailed code, the account is a real one.
  const { code } = await signInEmail(address);
  const confirmed = await auth("verify", {
    type: "email",
    email: address,
    token: code,
  });
  expect(confirmed.ok()).toBe(true);

  const signIn = await auth("token?grant_type=password", {
    email: address,
    password,
  });
  expect(signIn.status()).toBe(400);
  expect((await signIn.json()).error_code).toBe("invalid_credentials");
});

// The accessibility budget (spec §14.2, NFR-ACS-01) on S02, S03 and S04, in both themes.
async function seriousIssues(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter(({ impact }) => impact === "critical" || impact === "serious")
    .map(
      ({ id, nodes }) =>
        `${id}: ${nodes.map(({ target }) => target).join(", ")}`,
    );
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`axe finds no critical or serious issues on S02, S03 and S04 (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const address = newAddress();
    await askForCode(page, address);
    await expect(
      page.getByRole("heading", { name: "Enter your code" }),
    ).toBeVisible();
    expect(await seriousIssues(page), "S03").toEqual([]);

    const { link } = await signInEmail(address);
    await page.goto(link);
    expect(await seriousIssues(page), "S04").toEqual([]);
    await page.goto("/auth/confirm");
    expect(await seriousIssues(page), "S04, expired").toEqual([]);

    await page.goto("/sign-in");
    expect(await seriousIssues(page), "S02").toEqual([]);
  });
}
