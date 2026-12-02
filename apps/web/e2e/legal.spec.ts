// The landing page, the terms of use and the privacy notice (T19): S01, S05 and S06, signed out.
import { expect, test } from "@playwright/test";
import { seriousIssues } from "./support";

test("NF-PRIV-03 a first visit stores nothing, cookies or storage, before any consent", async ({
  page,
  context,
}) => {
  for (const path of ["/", "/sign-in", "/terms", "/privacy"]) {
    await page.goto(path);
    // Sign-in's Turnstile check runs, and its token enables Send code: nothing it needs is kept
    // on Curio's side either.
    if (path === "/sign-in")
      await expect(
        page.getByRole("button", { name: "Send code" }),
      ).toBeEnabled();
    expect(await context.cookies(), path).toEqual([]);
    const stored = await page.evaluate(async () => [
      ...Object.keys(localStorage),
      ...Object.keys(sessionStorage),
      ...(await indexedDB.databases()).map(({ name }) => `indexedDB ${name}`),
      ...(await caches.keys()).map((name) => `cache ${name}`),
    ]);
    expect(stored, path).toEqual([]);
  }
});

test("S01 leads to sign-in, and to the terms and privacy notice, which lead back", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "Find something to do tonight with other solo travellers",
    }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Privacy notice" }).click();
  await expect(page).toHaveURL("/privacy");
  await page.getByRole("link", { name: "3. Why we use it" }).click();
  await expect(page).toHaveURL("/privacy#why");
  await page.getByRole("link", { name: "Back to Curio" }).click();
  await page.getByRole("link", { name: "Terms of use" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Terms of use" }),
  ).toBeVisible();
  await page.goto("/");
  await page.getByRole("link", { name: "Get started" }).click();
  await expect(page).toHaveURL("/sign-in");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`axe finds no critical or serious issues on S01, S05 and S06 (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    for (const [path, name] of [
      ["/", "S01"],
      ["/?deleted=1", "S01 after deleting an account"],
      ["/terms", "S05"],
      ["/privacy", "S06"],
    ]) {
      await page.goto(path);
      expect(await seriousIssues(page), name).toEqual([]);
    }
  });
}
