// Discover on the local stack. The list (S13, S15) opens near where Vercel says the connection is,
// then near a place found by searching, then near the device; the feed (S09) shows a phone one card
// at a time; the map (S11, S12) has pins to press; the filters (S14) narrow all three. Playwright sends Vercel's headers and answers for
// Mapbox, so nothing leaves the machine.
import { expect, test, type Page } from "@playwright/test";
import { dateAt, daysAfter } from "@/shared/times";
import { connectionAt, publish, quietSpot, type Point } from "./activities";
import { standInForMapbox } from "./mapbox";
import {
  cspViolations,
  heading,
  onboard,
  seriousIssues,
  storedIn,
} from "./support";

const WALK = "Sunset walk to the viewpoint";

/** A button of the switch between Discover's views. */
const switchTo = (page: Page, name: string) =>
  page.getByRole("group", { name: "View" }).getByRole("button", { name });

/** How far past the screen the page itself reaches, and so scrolls. */
const overflowOf = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollHeight - innerHeight);

/** What Safari leaves of a recent iPhone's screen. */
const PHONE = {
  viewport: { width: 393, height: 660 },
  hasTouch: true,
  isMobile: true,
};

for (const colorScheme of ["light", "dark"] as const) {
  test(`E2E-23 Discover opens near the connection, then near a place searched for, then near the device, keeping none of them, with no critical or serious axe issues (${colorScheme})`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const spot = quietSpot();
    // North of every quiet spot, so nothing is ever on there.
    const elsewhere = {
      lat: Number((spot.lat + 15).toFixed(3)),
      lng: spot.lng,
    };
    await publish(browser, [{ title: WALK, at: spot }]);

    const context = await browser.newContext({
      colorScheme,
      extraHTTPHeaders: connectionAt(spot),
    });
    const page = await context.newPage();
    const violations = await cspViolations(page);
    await standInForMapbox(page, {
      name: "Elsewhere",
      where: "South Atlantic",
      ...elsewhere,
    });
    const addresses: string[] = [];
    page.on("request", (request) => addresses.push(request.url()));
    await onboard(page, "Nova");

    const walk = page.getByRole("article", { name: WALK });
    await expect(
      page.getByText("Near Reykjavík, within 25 km", { exact: true }),
    ).toBeVisible();
    await expect(walk).toContainText("The old harbour");
    await expect(walk).toContainText("Reykjavik time");
    await expect(walk).toContainText("6 spaces left");
    await expect(walk).toContainText("Hosted by Ana");
    await expect(walk).toContainText(/Starts in (1 hour 5\d min|2 hours)/);
    expect(await seriousIssues(page), "S13").toEqual([]);

    const changeArea = page.getByRole("button", { name: "Change area" });
    const picker = page.getByRole("dialog", { name: "Choose a place" });
    await changeArea.click();
    expect(await seriousIssues(page), "S15").toEqual([]);
    await picker.getByLabel("Search for a city or area").fill("Elsewhere");
    await page.keyboard.press("Enter");
    await picker.getByRole("button", { name: /^Elsewhere/ }).click();
    await expect(picker).toBeHidden();
    await expect(
      page.getByRole("heading", { name: "Nothing on near you yet" }),
    ).toBeVisible();
    await expect(
      page.getByText("Near Elsewhere, within 25 km", { exact: true }),
    ).toBeVisible();
    expect(await seriousIssues(page), "S13 with nothing on").toEqual([]);

    await changeArea.first().click();
    await picker.getByRole("button", { name: "Use my location" }).click();
    await expect(
      picker.getByText(/Other people never see your location/),
    ).toBeVisible();
    expect(await seriousIssues(page), "S15 explaining").toEqual([]);
    // Set only now: the browser forgets a stand-in location when Turnstile's frame on sign-in goes.
    await context.setGeolocation({ latitude: spot.lat, longitude: spot.lng });
    await context.grantPermissions(["geolocation"]);
    await picker.getByRole("button", { name: "Continue" }).click();
    await expect(
      page.getByText("Near you, within 25 km", { exact: true }),
    ).toBeVisible();
    await expect(walk).toBeVisible();

    // The place is still the one chosen after a visit to another page, and gone after a reload.
    await page.getByRole("link", { name: "Create" }).first().click();
    await expect(heading(page, "Verify your ID to host")).toBeVisible();
    await page.getByRole("link", { name: "Discover" }).first().click();
    await expect(
      page.getByText("Near you, within 25 km", { exact: true }),
    ).toBeVisible();
    await expect(walk).toBeVisible();
    await expect(page).toHaveURL("/");
    expect(await storedIn(page)).toEqual([]);
    const degrees = [spot.lat, spot.lng, elsewhere.lat].map(String);
    expect(
      addresses.filter((address) =>
        degrees.some((coordinate) => address.includes(coordinate)),
      ),
    ).toEqual([]);
    await page.reload();
    await expect(
      page.getByText("Near Reykjavík, within 25 km", { exact: true }),
    ).toBeVisible();
    expect(violations).toEqual([]);
    await context.close();
  });
}

/** The names of the feed's cards that show at all, in order. */
const cardsInView = (page: Page) =>
  page.locator("[data-card]").evaluateAll((cards) => {
    const { top, bottom } = document
      .querySelector("[role=feed]")!
      .parentElement!.getBoundingClientRect();
    return cards
      .filter((card) => {
        const box = card.getBoundingClientRect();
        return box.bottom > top + 1 && box.top < bottom - 1;
      })
      .map((card) => card.querySelector("h2")!.textContent);
  });

for (const colorScheme of ["light", "dark"] as const) {
  test(`WEB-UI-11 WEB-UI-13 a phone opens on the feed, a card at a time, and keeps the view it's switched to, with no critical or serious axe issues (${colorScheme})`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const spot = quietSpot();
    await publish(
      browser,
      [WALK, "Quiz night", "Harbour swim"].map((title) => ({
        title,
        at: spot,
      })),
    );
    const context = await browser.newContext({
      ...PHONE,
      colorScheme,
      extraHTTPHeaders: connectionAt(spot),
    });
    const page = await context.newPage();
    const violations = await cspViolations(page);
    await onboard(page, "Nova");

    await expect(page.getByRole("feed")).toBeVisible();
    await expect(switchTo(page, "Feed")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect.poll(() => cardsInView(page)).toEqual([WALK]);
    // The page itself doesn't scroll: the cards do, inside it.
    expect(await overflowOf(page)).toBeLessThanOrEqual(0);
    expect(await seriousIssues(page), "S09").toEqual([]);

    await page.keyboard.press("PageDown");
    await expect.poll(() => cardsInView(page)).toEqual(["Quiz night"]);
    await expect(
      page.getByRole("article", { name: "Quiz night" }),
    ).toBeFocused();
    await page
      .getByRole("article", { name: "Quiz night" })
      .getByRole("button", { name: "Next" })
      .tap();
    await expect.poll(() => cardsInView(page)).toEqual(["Harbour swim"]);
    await page.keyboard.press("PageUp");
    await expect.poll(() => cardsInView(page)).toEqual(["Quiz night"]);

    // With reduced motion a move is over at once.
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.keyboard.press("PageDown");
    expect(await cardsInView(page)).toEqual(["Harbour swim"]);
    await page.keyboard.press("PageDown");
    expect(await cardsInView(page)).toEqual([
      "That's everything near Reykjavík",
    ]);
    expect(await seriousIssues(page), "S09's end").toEqual([]);

    await switchTo(page, "List").tap();
    await expect(page).toHaveURL("/?view=list");
    await expect(page.getByRole("feed")).toBeHidden();
    await expect(page.getByRole("article")).toHaveCount(3);
    await page.reload();
    await expect(switchTo(page, "List")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("feed")).toBeHidden();
    await page.goBack();
    await expect(page.getByRole("feed")).toBeVisible();
    expect(await storedIn(page)).toEqual([]);
    expect(violations).toEqual([]);
    await context.close();
  });
}

/** Two activities in one area, and a third about 8 km north of them. */
const threeRound = (spot: Point) => [
  { title: WALK, at: spot },
  { title: "Quiz night", at: spot },
  { title: "Harbour swim", at: { lat: spot.lat + 0.07, lng: spot.lng } },
];

/** How many files big enough to be Mapbox's code the page has loaded. The next largest is far smaller. */
const mapsCodeLoaded = (page: Page) =>
  page.evaluate(
    () =>
      (
        performance.getEntriesByType("resource") as PerformanceResourceTiming[]
      ).filter(({ decodedBodySize }) => decodedBodySize > 1_000_000).length,
  );

const agreeToMaps = (page: Page) =>
  page.getByRole("button", { name: "Agree and show the map" });

for (const colorScheme of ["light", "dark"] as const) {
  test(`WEB-UI-05 WEB-UI-23 on a phone the map asks first, and a pin opens a sheet with what's there, with no critical or serious axe issues (${colorScheme})`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const spot = quietSpot();
    await publish(browser, threeRound(spot));
    const context = await browser.newContext({
      ...PHONE,
      colorScheme,
      extraHTTPHeaders: connectionAt(spot),
    });
    const page = await context.newPage();
    const violations = await cspViolations(page);
    const askedOfMapbox = await standInForMapbox(page);
    await onboard(page, "Nova");
    await switchTo(page, "Map").tap();

    await expect(agreeToMaps(page)).toBeVisible();
    expect(await seriousIssues(page), "S11 before agreeing").toEqual([]);
    expect(await storedIn(page), "NF-PRIV-03 before agreeing").toEqual([]);
    expect(askedOfMapbox, "NF-PRIV-03 before agreeing").toEqual([]);
    expect(await mapsCodeLoaded(page), "before agreeing").toBe(0);
    await agreeToMaps(page).tap();

    const both = page.getByRole("button", { name: "2 activities" });
    const swim = page.getByRole("button", { name: /Harbour swim$/ });
    await expect(both).toBeInViewport({ ratio: 1 });
    await expect(swim).toBeInViewport({ ratio: 1 });
    expect(await mapsCodeLoaded(page)).toBe(1);
    await expect(page.getByLabel("Mapbox homepage")).toBeVisible();
    await expect(page.getByText("© Mapbox © OpenStreetMap")).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(0);
    expect(await seriousIssues(page), "S11").toEqual([]);

    await both.tap();
    const sheet = page.getByRole("region", { name: /here$/ });
    await expect(sheet.getByRole("article", { name: WALK })).toBeFocused();
    await expect(both).toBeInViewport({ ratio: 1 });
    expect(await seriousIssues(page), "S12").toEqual([]);
    await sheet.getByRole("button", { name: "Next" }).tap();
    await expect(
      sheet.getByRole("article", { name: "Quiz night" }),
    ).toBeVisible();
    await sheet.getByRole("button", { name: "Close" }).tap();
    await expect(sheet).toBeHidden();
    await expect(both).toBeFocused();
    // The page itself doesn't scroll: the map has the room the header leaves.
    expect(await overflowOf(page)).toBeLessThanOrEqual(0);
    expect(violations).toEqual([]);
    await context.close();
  });

  test(`WEB-UI-05 WEB-UI-23 E2E-19 on desktop a pin picks out its rows by keyboard, and with Mapbox blocked the list stands in, with no critical or serious axe issues (${colorScheme})`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const spot = quietSpot();
    await publish(browser, threeRound(spot));
    const context = await browser.newContext({
      colorScheme,
      extraHTTPHeaders: connectionAt(spot),
    });
    const page = await context.newPage();
    const violations = await cspViolations(page);
    await onboard(page, "Nova");

    // Blocked from the start, as by a content blocker.
    await page.route(/mapbox\.com/, (route) => route.abort());
    await page.goto("/?view=map");
    await agreeToMaps(page).click();
    await expect(page.getByText("The map couldn't load.")).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(3);
    expect(await seriousIssues(page), "S11 with no map").toEqual([]);
    await switchTo(page, "Feed").click();
    await expect(page.getByRole("feed")).toBeVisible();
    await switchTo(page, "List").click();
    await expect(page.getByRole("article")).toHaveCount(3);

    await page.unroute(/mapbox\.com/);
    await standInForMapbox(page);
    await switchTo(page, "Map").click();
    const swim = page.getByRole("button", { name: /Harbour swim$/ });
    await expect(swim).toBeVisible();
    await swim.focus();
    await page.keyboard.press("Enter");
    const row = page.getByRole("article", { name: "Harbour swim" });
    await expect(row).toBeFocused();
    await expect(row).toBeInViewport();
    expect(await seriousIssues(page), "S11 with a row picked out").toEqual([]);
    expect(violations).toEqual([]);
    await context.close();
  });
}

for (const [device, screen] of [
  ["a phone", PHONE],
  ["a desktop", {}],
] as const)
  for (const colorScheme of ["light", "dark"] as const) {
    test(`E2E-24 filters on ${device} show only what matches in every view, and last until they're cleared, with no critical or serious axe issues (${colorScheme})`, async ({
      browser,
    }) => {
      test.setTimeout(90_000);
      const spot = quietSpot();
      const [walk, quiz, swim] = threeRound(spot);
      await publish(browser, [
        walk,
        { ...quiz, category: "going_out" },
        swim,
        { title: "Day trip", at: spot, inHours: 10 * 24 },
      ]);
      const context = await browser.newContext({
        ...screen,
        colorScheme,
        extraHTTPHeaders: connectionAt(spot),
      });
      const page = await context.newPage();
      const violations = await cspViolations(page);
      await standInForMapbox(page);
      await onboard(page, "Nova");
      const activities = page.getByRole("article");
      await expect(activities).toHaveCount(4);

      await page.getByRole("button", { name: "Filters" }).click();
      const sheet = page.getByRole("dialog", { name: "Filters" });
      expect(await seriousIssues(page), "S14").toEqual([]);
      for (const choice of ["Choose dates", "Outdoors", "5 km"])
        await sheet.getByText(choice, { exact: true }).click();
      const today = dateAt("UTC", Date.now());
      await sheet.getByLabel("From").fill(today);
      await sheet.getByLabel("To", { exact: true }).fill(daysAfter(today, 2));
      expect(await seriousIssues(page), "S14 with dates").toEqual([]);
      await expect(activities).toHaveCount(4);
      await sheet.getByRole("button", { name: "Show activities" }).click();
      const onlyTheWalk = async () => {
        await expect(page.getByText("3 filters")).toBeVisible();
        await expect(
          page.getByText("Near Reykjavík, within 5 km", { exact: true }),
        ).toBeVisible();
        await expect(activities).toHaveCount(1);
        await expect(activities).toContainText(WALK);
      };
      await onlyTheWalk();
      if (screen === PHONE)
        // The line that says how many leaves the feed's page as still as it was.
        expect(await overflowOf(page)).toBeLessThanOrEqual(0);
      expect(await seriousIssues(page), "filters on").toEqual([]);

      await switchTo(page, "Map").click();
      await agreeToMaps(page).click();
      await expect(page.getByRole("button", { name: WALK })).toBeVisible();
      await expect(
        page.getByRole("button", { name: /activities$|swim$|trip$/ }),
      ).toHaveCount(0);
      await page.goBack();
      await onlyTheWalk();
      await page.goBack();
      await expect(activities).toHaveCount(4);
      await expect(page.getByText("3 filters")).toBeHidden();
      await page.goForward();
      await onlyTheWalk();
      await page.reload();
      await onlyTheWalk();
      await page.getByRole("button", { name: "Clear filters" }).click();
      await expect(activities).toHaveCount(4);
      await expect(page).toHaveURL("/");
      expect(violations).toEqual([]);
      await context.close();
    });
  }

test("WEB-UI-05 the map can be tried again after the connection drops while its code is on its way", async ({
  browser,
}) => {
  const spot = quietSpot();
  const context = await browser.newContext({
    extraHTTPHeaders: connectionAt(spot),
  });
  await publish(browser, [{ title: WALK, at: spot }]);
  const page = await context.newPage();
  await standInForMapbox(page);
  await onboard(page, "Nova");
  await page.route("**/_next/static/**/*.js", (route) => route.abort());
  await switchTo(page, "Map").click();
  await expect(page.getByText("The map couldn't load.")).toBeVisible();
  await expect(page.getByRole("article", { name: WALK })).toBeVisible();

  await page.unroute("**/_next/static/**/*.js");
  await page.getByRole("button", { name: "Try again" }).click();
  await agreeToMaps(page).click();
  await expect(page.getByRole("button", { name: WALK })).toBeVisible();
  await context.close();
});
