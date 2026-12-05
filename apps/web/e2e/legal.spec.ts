// The landing page, the terms of use and the privacy notice (T19, T82): S01, S05 and S06, signed out.
import { expect, type Page, test } from "@playwright/test";
import { seriousIssues } from "./support";

test("NF-PRIV-03 a first visit stores nothing, cookies or storage, before any consent", async ({
  page,
  context,
}) => {
  for (const path of ["/", "/sign-in", "/terms", "/privacy"]) {
    await page.goto(path);
    // S01's controls keep their state in memory only: pausing and opening a plan store nothing.
    if (path === "/") {
      await page.getByRole("button", { name: "Pause motion" }).click();
      await page.getByRole("button", { name: /Sunset walk/ }).click();
      await page.keyboard.press("Escape");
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

// Where a floating plan is now, to the tenth of a pixel.
async function placeOf(page: Page) {
  return page.getByRole("button", { name: /Sunset walk/ }).evaluate((plan) => {
    const { x, y } = plan.getBoundingClientRect();
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
}

test("NF-A11Y-04 S01's floating plans drift until paused, then hold still", async ({
  page,
}) => {
  await page.goto("/");
  // Past the entrance, which lasts about a second.
  await page.waitForTimeout(1500);
  const before = await placeOf(page);
  await page.waitForTimeout(1000);
  expect(await placeOf(page), "the plans drift").not.toBe(before);
  await page.getByRole("button", { name: "Pause motion" }).click();
  // The pause takes a frame to reach the compositor.
  await page.waitForTimeout(200);
  const paused = await placeOf(page);
  await page.waitForTimeout(1000);
  expect(await placeOf(page), "the plans hold still").toBe(paused);
  await expect(page.getByRole("button", { name: "Play motion" })).toBeVisible();
});

test("NF-A11Y-04 with reduced motion S01's plans never move, and there's nothing to pause", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const first = await placeOf(page);
  await page.waitForTimeout(1500);
  expect(await placeOf(page)).toBe(first);
  await expect(page.getByRole("button", { name: "Pause motion" })).toBeHidden();
});

test("S01 opens a floating plan as its card and closes it, within its CSP (WEB-ACT-12)", async ({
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
  // The pointer's lean writes the field's style from script, which the CSP must still allow.
  await page.mouse.move(300, 300);
  await page.mouse.move(900, 500);
  // The plans drift, so they're never still enough for Playwright's own wait.
  await page.getByRole("button", { name: /Quiz night/ }).click({ force: true });
  const card = page.getByRole("dialog", {
    name: "Quiz night at the hostel bar",
  });
  await expect(card).toBeVisible();
  await expect(card).toContainText("12 going, 4 spaces left");
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect(page.getByRole("button", { name: /Quiz night/ })).toBeFocused();
  expect(violations).toEqual([]);
});

// Short phones squeeze the hero, so its floating plans must still keep off the text and stay on top
// where they're tapped.
for (const [width, height] of [
  [320, 568],
  [360, 740],
  [375, 667],
  [390, 844],
  [1440, 900],
] as const)
  test(`S01's floating plans keep clear of its text and can be tapped, at ${width} by ${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const problems = await page.evaluate(() => {
      const copy = document.getElementById("landing-title")!.parentElement!;
      const text = [...copy.children].map((el) => el.getBoundingClientRect());
      const items = [...copy.nextElementSibling!.children].filter(
        (el) => getComputedStyle(el).display !== "none",
      );
      const found: string[] = [];
      // First every overlap, measured before anything scrolls.
      for (const item of items) {
        const box = item.getBoundingClientRect();
        if (
          text.some(
            (t) =>
              box.left < t.right &&
              t.left < box.right &&
              box.top < t.bottom &&
              t.top < box.bottom,
          )
        )
          found.push(`overlaps the text: ${item.textContent}`);
      }
      // Then each plan is on top where it's tapped. elementFromPoint sees only the viewport, and
      // short screens put some plans below it.
      for (const plan of copy.nextElementSibling!.querySelectorAll("button")) {
        if (!plan.checkVisibility()) continue;
        plan.scrollIntoView({ block: "center" });
        const b = plan.getBoundingClientRect();
        const top = document.elementFromPoint(
          b.x + b.width / 2,
          b.y + b.height / 2,
        );
        if (!plan.contains(top)) found.push(`covered: ${plan.textContent}`);
      }
      return found;
    });
    expect(problems).toEqual([]);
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
    await page
      .getByRole("button", { name: /Sunset walk/ })
      .click({ force: true });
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
