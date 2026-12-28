// Discover on the local stack. The list (S13, S15) opens near where Vercel says the connection is,
// then near a place found by searching, then near the device; the feed (S09) shows a phone one card
// at a time. Playwright sends Vercel's headers and answers for Mapbox, so nothing leaves the machine.
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  cspViolations,
  heading,
  onboard,
  seriousIssues,
  sessionOf,
  storedIn,
  supabase,
} from "./support";
import { becomeVerified } from "./verified";

const HOUR = 60 * 60 * 1000;

type Point = { lat: number; lng: number };

/**
 * Somewhere in the South Atlantic, where no other journey posts anything. Always to three decimal
 * places, as the page rounds a location, so it can be looked for as it's written.
 */
function quietSpot(): Point {
  const within10From = (degrees: number) =>
    Number(
      (degrees + Math.floor(Math.random() * 1000) / 100 + 0.005).toFixed(3),
    );
  return { lat: within10From(-50), lng: within10From(-30) };
}

const WALK = "Sunset walk to the viewpoint";

/**
 * Publishes activities as someone new who has passed the ID check: the first two hours from now,
 * and each of the others an hour after the one before.
 */
async function publishAt(
  browser: Browser,
  point: Point,
  titles: string[] = [WALK],
) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await becomeVerified(page);
  const { accessToken } = await sessionOf(page);
  // Reykjavik's clocks are always on UTC, so the times need no working out.
  const inHours = (hours: number) =>
    new Date(Date.now() + hours * HOUR)
      .toISOString()
      .replace(/\.\d+Z$/, "+00:00");
  for (const [position, title] of titles.entries()) {
    const response = await fetch(
      `${supabase.url}/rest/v1/rpc/create_activity`,
      {
        method: "POST",
        headers: {
          apikey: supabase.key,
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: crypto.randomUUID(),
          details: {
            title,
            description: null,
            category: "outdoors",
            timezone: "Atlantic/Reykjavik",
            starts_at: inHours(position + 2),
            ends_at: inHours(position + 3),
            area_label: "The old harbour",
            max_participants: 6,
          },
          meeting_point: point,
          meeting_note: null,
          hostel_id: null,
        }),
      },
    );
    expect(response.status, await response.text()).toBe(200);
  }
  await context.close();
}

/** The headers Vercel adds, saying a connection is from Reykjavík at this point. */
const connectionAt = ({ lat, lng }: Point) => ({
  "x-vercel-ip-latitude": String(lat),
  "x-vercel-ip-longitude": String(lng),
  "x-vercel-ip-city": "Reykjav%C3%ADk",
});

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
    await publishAt(browser, spot);

    const context = await browser.newContext({
      colorScheme,
      extraHTTPHeaders: connectionAt(spot),
    });
    const page = await context.newPage();
    const violations = await cspViolations(page);
    await page.route("https://api.mapbox.com/search/**", (route) =>
      route.fulfill({
        json: {
          features: [
            {
              properties: {
                mapbox_id: "elsewhere",
                name: "Elsewhere",
                place_formatted: "South Atlantic",
                coordinates: {
                  latitude: elsewhere.lat,
                  longitude: elsewhere.lng,
                },
              },
            },
          ],
        },
      }),
    );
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
    await publishAt(browser, spot, [WALK, "Quiz night", "Harbour swim"]);
    const context = await browser.newContext({
      colorScheme,
      // What Safari leaves of a recent iPhone's screen.
      viewport: { width: 393, height: 660 },
      hasTouch: true,
      isMobile: true,
      extraHTTPHeaders: connectionAt(spot),
    });
    const page = await context.newPage();
    const violations = await cspViolations(page);
    await onboard(page, "Nova");

    const switchTo = (name: string) =>
      page.getByRole("group", { name: "View" }).getByRole("button", { name });
    await expect(page.getByRole("feed")).toBeVisible();
    await expect(switchTo("Feed")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => cardsInView(page)).toEqual([WALK]);
    // The page itself doesn't scroll: the cards do, inside it.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollHeight - innerHeight,
      ),
    ).toBeLessThanOrEqual(0);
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

    await switchTo("List").tap();
    await expect(page).toHaveURL("/?view=list");
    await expect(page.getByRole("feed")).toBeHidden();
    await expect(page.getByRole("article")).toHaveCount(3);
    await page.reload();
    await expect(switchTo("List")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("feed")).toBeHidden();
    await page.goBack();
    await expect(page.getByRole("feed")).toBeVisible();
    expect(await storedIn(page)).toEqual([]);
    expect(violations).toEqual([]);
    await context.close();
  });
}
