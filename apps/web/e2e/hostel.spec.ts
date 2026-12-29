// Registering a hostel on the local stack (S30, S40, S41), its place found with a stand-in for
// Mapbox's search.
import { expect, test, type Page } from "@playwright/test";
import { standInForMapbox } from "./mapbox";
import {
  cspViolations,
  heading,
  seriousIssues,
  sessionOf,
  supabase,
} from "./support";
import { becomeVerified, onVerify } from "./verified";

/** In Madrid, so a time zone taken from anywhere but the pin would show. */
const PLAZA_MAYOR = {
  name: "Plaza Mayor",
  where: "Madrid, Spain",
  lat: 40.4155,
  lng: -3.7074,
};

/** The signed-in person's applications, read with their own session. */
async function applicationsOf(page: Page) {
  const { accessToken } = await sessionOf(page);
  const response = await fetch(
    `${supabase.url}/rest/v1/rpc/my_hostel_applications`,
    {
      method: "POST",
      headers: {
        apikey: supabase.key,
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
  return response.json();
}

const openFromProfile = async (page: Page) => {
  await page.goto("/profile");
  await page.getByRole("link", { name: /^Register a hostel/ }).click();
};

for (const colorScheme of ["light", "dark"] as const) {
  test(`E2E-26 a verified person registers a hostel from their profile, then opens it again, with no critical or serious axe issues (${colorScheme})`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme });
    const violations = await cspViolations(page);
    await standInForMapbox(page, PLAZA_MAYOR);
    await becomeVerified(page);

    await openFromProfile(page);
    await expect(page).toHaveURL("/profile/hostel/apply");
    await expect(heading(page, "Register a hostel")).toBeVisible();
    const submit = page.getByRole("button", { name: "Submit application" });
    await submit.click();
    await expect(page.getByLabel("Hostel name")).toBeFocused();
    expect(await seriousIssues(page), "S40 with errors").toEqual([]);

    await page.getByLabel("Hostel name").fill("Hostal del Sol");
    await page.getByLabel("Address").fill("Calle de la Prueba 3");
    await page.getByLabel("City").fill("Madrid");
    await page.getByLabel("Country").selectOption("Spain");
    await page.getByLabel(/^Website/).fill("https://hostal-del-sol.example");
    await page.getByLabel("Contact email").fill("desk@hostal-del-sol.example");
    await page.getByLabel(/^Contact phone/).fill("+34 910 000 000");
    await page.getByLabel("Your role at the hostel").fill("Manager");

    await page.getByRole("button", { name: "Set location" }).click();
    const picker = page.getByRole("dialog", { name: "Location" });
    await picker
      .getByRole("button", { name: "Agree and show the map" })
      .click();
    await expect(picker.getByRole("button", { name: "Search" })).toBeEnabled();
    await picker.getByLabel("Search for a place").fill("Plaza Mayor");
    await picker.getByRole("button", { name: "Search" }).click();
    await picker.getByRole("button", { name: /^Plaza Mayor/ }).click();
    await picker.locator("canvas").click();
    await expect(picker.getByText("Pin placed")).toBeVisible();
    expect(await seriousIssues(page), "the location's map").toEqual([]);
    await picker.getByRole("button", { name: "Use this location" }).click();
    await expect(picker).toBeHidden();
    await expect(
      page.getByRole("button", { name: "Change location" }),
    ).toBeFocused();
    expect(await seriousIssues(page), "S40 filled in").toEqual([]);

    await submit.click();
    await expect(page).toHaveURL("/profile/hostel");
    await expect(heading(page, "Hostel application")).toBeVisible();
    const waiting = page.getByRole("heading", { name: "Waiting for review" });
    await expect(waiting).toBeVisible();
    await expect(page.getByText("Hostal del Sol")).toBeVisible();
    await expect(page.getByText("+34 910 000 000")).toBeVisible();
    expect(await seriousIssues(page), "S41 pending").toEqual([]);

    // Opened again, by either way in, it's the application and never a second form.
    await openFromProfile(page);
    await expect(page).toHaveURL("/profile/hostel");
    await expect(waiting).toBeVisible();
    await page.goto("/profile/hostel/apply");
    await expect(page).toHaveURL("/profile/hostel");
    await expect(submit).toHaveCount(0);

    const [application, ...others] = await applicationsOf(page);
    expect(others).toEqual([]);
    expect(application).toMatchObject({
      name: "Hostal del Sol",
      country: "ES",
      timezone: "Europe/Madrid",
      status: "pending",
    });
    // The middle of the map, which the search left on the place found.
    expect(application.location.lat).toBeCloseTo(PLAZA_MAYOR.lat, 2);
    expect(application.location.lng).toBeCloseTo(PLAZA_MAYOR.lng, 2);
    expect(violations).toEqual([]);
  });
}

test("E2E-26 someone not verified is shown how to be, not the form", async ({
  page,
}) => {
  await onVerify(page);
  await openFromProfile(page);
  await expect(
    heading(page, "Verify your ID to register a hostel"),
  ).toBeVisible();
  await expect(page.getByLabel("Hostel name")).toHaveCount(0);
  expect(await seriousIssues(page), "S40 unverified").toEqual([]);
});
