// Discover's list on the local stack (S13, S15): it opens near where Vercel says the connection is,
// then near a place found by searching, then near the device. Playwright sends Vercel's headers and
// answers for Mapbox, so nothing leaves the machine.
import { expect, test, type Browser } from "@playwright/test";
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

/** Publishes an activity two hours from now, as someone new who has passed the ID check. */
async function publishAt(browser: Browser, point: Point) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await becomeVerified(page);
  const { accessToken } = await sessionOf(page);
  // Reykjavik's clocks are always on UTC, so the times need no working out.
  const inHours = (hours: number) =>
    new Date(Date.now() + hours * HOUR)
      .toISOString()
      .replace(/\.\d+Z$/, "+00:00");
  const response = await fetch(`${supabase.url}/rest/v1/rpc/create_activity`, {
    method: "POST",
    headers: {
      apikey: supabase.key,
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      id: crypto.randomUUID(),
      details: {
        title: "Sunset walk to the viewpoint",
        description: null,
        category: "outdoors",
        timezone: "Atlantic/Reykjavik",
        starts_at: inHours(2),
        ends_at: inHours(3),
        area_label: "The old harbour",
        max_participants: 6,
      },
      meeting_point: point,
      meeting_note: null,
      hostel_id: null,
    }),
  });
  expect(response.status, await response.text()).toBe(200);
  await context.close();
}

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
      extraHTTPHeaders: {
        "x-vercel-ip-latitude": String(spot.lat),
        "x-vercel-ip-longitude": String(spot.lng),
        "x-vercel-ip-city": "Reykjav%C3%ADk",
      },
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

    const walk = page.getByRole("article", {
      name: "Sunset walk to the viewpoint",
    });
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
