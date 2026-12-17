// The landing page, the terms of use and the privacy notice (T19, T82, T83): S01, S05 and S06, signed out.
import { expect, type Page, test } from "@playwright/test";
import { seriousIssues } from "./support";

test("NF-PRIV-03 a first visit stores nothing, cookies or storage, before any consent", async ({
  page,
  context,
}) => {
  for (const path of ["/", "/sign-in", "/terms", "/privacy"]) {
    await page.goto(path);
    // S01's controls keep their state in memory only: pausing, opening a plan and tearing a tab
    // store nothing.
    if (path === "/") {
      await page.getByRole("button", { name: "Pause scene" }).click();
      await page.getByRole("button", { name: /Northern lights walk/ }).click();
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: /tab 1 of 6/ }).click();
    }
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
    page.getByRole("heading", { name: "Travel solo, never on your own." }),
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
  await page.getByRole("link", { name: "Start exploring" }).click();
  await expect(page).toHaveURL("/sign-in");
});

// A fingerprint of what the scene shows now, and what the plan list says.
async function sceneOf(page: Page) {
  return page
    .getByRole("region", { name: /Travel solo/ })
    .locator("canvas")
    .first()
    .evaluate((scene: HTMLCanvasElement) => {
      let hash = 0;
      for (const ch of scene.toDataURL())
        hash = (hash * 31 + ch.charCodeAt(0)) | 0;
      return hash;
    });
}

const listOf = (page: Page) =>
  page.getByRole("list", { name: /Coming up near/ }).innerText();

test("NF-A11Y-04 S01's scene and plan list move until paused, then hold still", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForTimeout(500);
  const before = await sceneOf(page);
  await page.waitForTimeout(500);
  expect(await sceneOf(page), "the scene moves").not.toBe(before);
  await page.getByRole("button", { name: "Pause scene" }).click();
  // The last frame drawn before the pause takes effect.
  await page.waitForTimeout(200);
  const scene = await sceneOf(page);
  const list = await listOf(page);
  // Longer than the list's gap between changes.
  await page.waitForTimeout(3600);
  expect(await sceneOf(page), "the scene holds still").toBe(scene);
  expect(await listOf(page), "the list holds still").toBe(list);
  await expect(page.getByRole("button", { name: "Play scene" })).toBeVisible();
});

test("NF-A11Y-04 with reduced motion S01's scene and list never move, and there's nothing to pause", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.waitForTimeout(200);
  const scene = await sceneOf(page);
  const list = await listOf(page);
  await page.waitForTimeout(3600);
  expect(await sceneOf(page)).toBe(scene);
  expect(await listOf(page)).toBe(list);
  await expect(page.getByRole("button", { name: "Pause scene" })).toBeHidden();
});

test("S01 opens a plan as its card and tears off a tab, within its CSP (WEB-ACT-12)", async ({
  page,
}) => {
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
  await page.goto("/");
  // Paused, so no one joins the plan while the card is checked.
  await page.getByRole("button", { name: "Pause scene" }).click();
  const plan = page.getByRole("button", { name: /Northern lights walk/ });
  await plan.click();
  const card = page.getByRole("dialog", { name: "Northern lights walk" });
  await expect(card).toBeVisible();
  await expect(card).toContainText("6 going, 4 spaces left");
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect(plan).toBeFocused();
  // Dragging a tab writes its stretch from script, which the CSP must still allow.
  const tab = page.getByRole("button", { name: /tab 2 of 6/ });
  await tab.scrollIntoViewIfNeeded();
  const box = (await tab.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 30, { steps: 4 });
  await page.mouse.move(box.x + box.width / 2, box.y + 60, { steps: 4 });
  await page.mouse.up();
  // Torn, it leaves the page's controls, and the next tab still answers a key press.
  await expect(tab).toHaveCount(0);
  const next = page.getByRole("button", { name: /tab 3 of 6/ });
  await next.press("Enter");
  await expect(next).toHaveCount(0);
  expect(violations).toEqual([]);
});

test("S01's tear-off tabs still answer a key press after a drag is cancelled", async ({
  page,
}) => {
  await page.goto("/");
  const tab = page.getByRole("button", { name: /tab 4 of 6/ });
  await tab.scrollIntoViewIfNeeded();
  const box = (await tab.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 20, { steps: 2 });
  // As when a touch is interrupted: no release, so no click follows.
  await tab.dispatchEvent("pointercancel");
  const next = page.getByRole("button", { name: /tab 5 of 6/ });
  await next.press("Enter");
  await expect(next).toHaveCount(0);
  await page.mouse.up();
});

test("S01's list holds still while a plan is open, so closing it gives the focus back to its row", async ({
  page,
}) => {
  await page.goto("/");
  const plan = page.getByRole("button", { name: /Northern lights walk/ });
  await plan.click();
  const list = await listOf(page);
  // Longer than the list's gap between changes.
  await page.waitForTimeout(3600);
  expect(await listOf(page)).toBe(list);
  await page.keyboard.press("Escape");
  await expect(plan).toBeFocused();
});

test("S01's tear-off tabs tear from the keyboard too, and focus moves to the next", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /tab 6 of 6/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /tab 1 of 6/ })).toBeFocused();
  for (let tab = 1; tab <= 5; tab++) await page.keyboard.press("Enter");
  await expect(page.getByText("All taken. More rides on Curio.")).toBeFocused();
});

// Short phones squeeze the hero.
for (const [width, height] of [
  [320, 568],
  [360, 740],
  [375, 667],
  [390, 844],
  [1440, 900],
] as const)
  test(`S01 fits the screen and its controls can be tapped, at ${width} by ${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      "nothing runs off the side",
    ).toBeLessThanOrEqual(width);
    // A trial click fails if anything else would take the tap at the control's centre.
    const controls = await page
      .locator("header, section")
      .getByRole("button")
      .or(page.locator("header, section").getByRole("link"))
      .all();
    expect(controls.length, "controls to tap").toBeGreaterThan(5);
    for (const control of controls)
      if (await control.isVisible())
        await control.click({ trial: true, timeout: 2_000 });
  });

for (const colorScheme of ["light", "dark"] as const) {
  test(`NF-A11Y-01 axe finds no critical or serious issues on S01, S05 and S06 (${colorScheme})`, async ({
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
    await page.goto("/");
    await page.getByRole("button", { name: /Northern lights walk/ }).click();
    // Checked once the card has finished fading in, when its text is fully opaque.
    await page
      .getByRole("dialog")
      .evaluate((card) =>
        Promise.all(
          card.getAnimations({ subtree: true }).map((a) => a.finished),
        ),
      );
    expect(await seriousIssues(page), "S01 with a plan open").toEqual([]);
  });
}
