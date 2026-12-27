// Creating an activity on the local stack (S24, S25). Playwright answers for Mapbox with an empty map
// and one place to find, so nothing leaves the machine; the map itself is the real one.
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  cspViolations,
  heading,
  seriousIssues,
  storedIn,
  supabase,
} from "./support";
import { becomeVerified, onVerify } from "./verified";

// The meeting point is in Madrid, an hour ahead of here, and never on UTC as CI is, so times sent in
// any zone but its own would show.
test.use({ timezoneId: "Europe/London" });

const EMPTY_MAP = {
  version: 8,
  sources: {},
  layers: [
    { id: "land", type: "background", paint: { "background-color": "#dde" } },
  ],
};
const PLAZA_MAYOR = { lat: 40.4155, lng: -3.7074 };
const MADRID = {
  features: [
    {
      properties: {
        mapbox_id: "madrid",
        name: "Plaza Mayor",
        place_formatted: "Madrid, Spain",
        coordinates: { latitude: PLAZA_MAYOR.lat, longitude: PLAZA_MAYOR.lng },
      },
    },
  ],
};

/** Answers for Mapbox, and gives the addresses it has been asked for. */
async function standInForMapbox(page: Page) {
  const asked: string[] = [];
  await page.route(/^https:\/\/(api|events)\.mapbox\.com\//, (route) => {
    const { hostname, pathname } = new URL(route.request().url());
    asked.push(hostname + pathname);
    if (hostname.startsWith("events.")) return route.fulfill({ status: 204 });
    if (pathname.startsWith("/styles/"))
      return route.fulfill({ json: EMPTY_MAP });
    if (pathname.startsWith("/search/")) return route.fulfill({ json: MADRID });
    return route.fulfill({ json: {} });
  });
  return asked;
}

/** Tomorrow at a time of day, as a datetime-local input takes it. */
function tomorrowAt(time: string) {
  const day = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return `${day.toISOString().slice(0, 10)}T${time}`;
}

/** An instant as Madrid's clocks show it, written as a datetime-local input writes it. */
const inMadrid = (instant: string) =>
  new Date(instant)
    .toLocaleString("sv-SE", {
      timeZone: "Europe/Madrid",
      dateStyle: "short",
      timeStyle: "short",
    })
    .replace(" ", "T");

/** Presses Tab until a control has the focus, as someone without a mouse would. */
async function tabTo(page: Page, control: Locator) {
  await expect(async () => {
    await page.keyboard.press("Tab");
    await expect(control).toBeFocused({ timeout: 50 });
  }).toPass({ intervals: [0] });
}

/** A point as the Data API gives it: PostGIS's binary form, in hex, longitude first. */
function readPoint(hex: string) {
  const bytes = Buffer.from(hex, "hex");
  return { lng: bytes.readDoubleLE(9), lat: bytes.readDoubleLE(17) };
}

/** The activities the signed-in person hosts, read with their own session. */
async function hostedBy(page: Page) {
  const cookies = await page.context().cookies();
  const session = cookies
    .filter(({ name }) => /-auth-token(\.\d+)?$/.test(name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ value }) => value)
    .join("")
    .slice("base64-".length);
  const { access_token, user } = JSON.parse(
    Buffer.from(session, "base64url").toString(),
  );
  const response = await fetch(
    `${supabase.url}/rest/v1/activities?host_id=eq.${user.id}&select=title,timezone,starts_at,ends_at,activity_locations(location,meeting_note)`,
    {
      headers: {
        apikey: supabase.key,
        Authorization: `Bearer ${access_token}`,
      },
    },
  );
  return response.json();
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`E2E-22 a verified person publishes an activity, by keyboard, with no critical or serious axe issues (${colorScheme})`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme });
    const violations = await cspViolations(page);
    const askedOfMapbox = await standInForMapbox(page);
    await becomeVerified(page);

    await page.goto("/create");
    await expect(heading(page, "Create activity")).toBeVisible();
    const publish = page.getByRole("button", { name: "Publish" });
    await tabTo(page, publish);
    await page.keyboard.press("Enter");
    await expect(page.getByText("Check the highlighted fields")).toBeVisible();
    await expect(page.getByLabel("Title")).toBeFocused();
    expect(await seriousIssues(page), "S24 with errors").toEqual([]);

    await page.keyboard.type("Sunrise run round the old town");
    await tabTo(page, page.getByLabel("Going out"));
    for (let choice = 0; choice < 3; choice++)
      await page.keyboard.press("ArrowRight");
    await expect(page.getByLabel("Outdoors")).toBeChecked();
    await tabTo(page, page.getByLabel("Starts"));
    // Set rather than typed: whether the day or the month comes first depends on the computer.
    await page.getByLabel("Starts").fill(tomorrowAt("07:30"));
    await tabTo(page, page.getByLabel("Ends"));
    await page.getByLabel("Ends").fill(tomorrowAt("08:30"));
    await tabTo(page, page.getByLabel("General area"));
    await page.keyboard.type("La Latina, Madrid");

    await tabTo(page, page.getByRole("button", { name: "Set meeting point" }));
    await page.keyboard.press("Enter");
    const picker = page.getByRole("dialog", { name: "Meeting point" });
    const showMap = picker.getByRole("button", {
      name: "Agree and show the map",
    });
    await expect(showMap).toBeVisible();
    expect(await seriousIssues(page), "S25 before agreeing").toEqual([]);
    expect(await storedIn(page), "NF-PRIV-03 before agreeing").toEqual([]);
    expect(askedOfMapbox, "NF-PRIV-03 before agreeing").toEqual([]);
    await tabTo(page, showMap);
    await page.keyboard.press("Enter");

    const search = picker.getByRole("button", { name: "Search" });
    await expect(search).toBeEnabled();
    expect(await seriousIssues(page), "S25").toEqual([]);
    await tabTo(page, picker.getByLabel("Search for a place"));
    await page.keyboard.type("Plaza Mayor");
    await page.keyboard.press("Enter");
    const found = picker.getByRole("button", { name: /^Plaza Mayor/ });
    await expect(found).toBeVisible();
    await tabTo(page, found);
    await page.keyboard.press("Enter");

    // The focus is on the map now, whose arrow keys move it under the pin.
    const place = picker.getByRole("button", { name: "Place pin at centre" });
    await expect(place).toBeDisabled();
    // With the results gone, the map's box changes size, which in mid-zoom would shift its middle.
    await page.waitForTimeout(500);
    await page.keyboard.press("+");
    // Long enough for the zoom to end, which leaves the middle on the place found.
    await page.waitForTimeout(500);
    await expect(place).toBeDisabled();
    await page.keyboard.press("ArrowRight");
    await expect(place).toBeEnabled();
    await tabTo(page, place);
    await page.keyboard.press("Enter");
    await expect(picker.getByText("Pin placed")).toBeVisible();
    await expect(picker.getByRole("button", { name: "Move" })).toBeFocused();
    expect(await seriousIssues(page), "S25 with the pin placed").toEqual([]);
    await tabTo(page, picker.getByLabel(/^Note for people going/));
    await page.keyboard.type("By the kiosk");
    await tabTo(
      page,
      picker.getByRole("button", { name: "Use this meeting point" }),
    );
    await page.keyboard.press("Enter");

    await expect(picker).toBeHidden();
    await expect(
      page.getByRole("button", { name: "Change meeting point" }),
    ).toBeFocused();
    await expect(
      page.getByText("Madrid time, taken from the meeting point"),
    ).toBeVisible();
    await tabTo(page, page.getByLabel("Spaces"));
    await page.keyboard.type("8");
    expect(await seriousIssues(page), "S24 filled in").toEqual([]);

    await tabTo(page, publish);
    await page.keyboard.press("Enter");
    await expect(page.getByText("Your activity is published")).toBeVisible();
    await expect(page).toHaveURL("/");

    const [activity, ...others] = await hostedBy(page);
    expect(others).toEqual([]);
    expect(activity).toMatchObject({
      title: "Sunrise run round the old town",
      timezone: "Europe/Madrid",
      activity_locations: { meeting_note: "By the kiosk" },
    });
    expect(inMadrid(activity.starts_at)).toBe(tomorrowAt("07:30"));
    expect(inMadrid(activity.ends_at)).toBe(tomorrowAt("08:30"));
    // The host's own point: level with the place found, and one press of the arrow to its east.
    const point = readPoint(activity.activity_locations.location);
    expect(point.lat).toBeCloseTo(PLAZA_MAYOR.lat, 4);
    expect(point.lng).toBeGreaterThan(PLAZA_MAYOR.lng);
    expect(point.lng).toBeLessThan(PLAZA_MAYOR.lng + 0.01);
    expect(violations).toEqual([]);
  });
}

test("E2E-22 published by a try whose answer was lost, an activity isn't published twice, and the host hears that later changes weren't", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await standInForMapbox(page);
  await becomeVerified(page);
  await page.goto("/create");
  await page.getByLabel("Title").fill("Sunrise run");
  await page.getByText("Outdoors").click();
  await page.getByLabel("Starts").fill(tomorrowAt("07:30"));
  await page.getByLabel("Ends").fill(tomorrowAt("08:30"));
  await page.getByLabel("General area").fill("La Latina, Madrid");
  await page.getByLabel("Spaces").fill("8");
  await page.getByRole("button", { name: "Set meeting point" }).click();
  const picker = page.getByRole("dialog", { name: "Meeting point" });
  await picker.getByRole("button", { name: "Agree and show the map" }).click();
  await expect(picker.getByRole("button", { name: "Search" })).toBeEnabled();
  await picker.locator("canvas").click();
  await picker.getByRole("button", { name: "Use this meeting point" }).click();

  // The server publishes it, and the connection drops before the answer arrives.
  await page.route("**/create", async (route) => {
    await route.fetch();
    await route.abort();
  });
  const publish = page.getByRole("button", { name: "Publish" });
  await publish.click();
  await expect(
    page.getByText("Something went wrong. Please try again later"),
  ).toBeVisible();
  await page.unroute("**/create");

  // Nobody changes a title in under a second, which is how an earlier try is told from this one.
  await page.waitForTimeout(1_500);
  await page.getByLabel("Title").fill("Sunset run");
  await publish.click();
  await expect(
    page.getByText(
      "Your activity was already published, without your latest changes.",
    ),
  ).toBeVisible();
  expect(await hostedBy(page)).toMatchObject([{ title: "Sunrise run" }]);
});

test("E2E-22 someone not verified is shown how to be, not the form", async ({
  page,
}) => {
  await onVerify(page);
  await page.goto("/create");
  await expect(heading(page, "Verify your ID to host")).toBeVisible();
  await expect(page.getByLabel("Title")).toHaveCount(0);
  expect(await seriousIssues(page), "S24 unverified").toEqual([]);
  await page.getByRole("link", { name: "Verify my ID" }).click();
  await expect(page).toHaveURL("/verify");
});
