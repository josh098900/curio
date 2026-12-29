// Joining and leaving on the local stack: from a card and an activity's own page (S09, S10, S17, S19,
// S22), then in Your plans (S28). Playwright answers for Mapbox and Stripe's window, so nothing leaves
// the machine.
import { expect, test, type Page } from "@playwright/test";
import { callAs, connectionAt, publish, quietSpot } from "./activities";
import { standInForMapbox } from "./mapbox";
import {
  cspViolations,
  heading,
  onboard,
  seriousIssues,
  storedIn,
} from "./support";
import { becomeVerified, standInForStripe, takeCheck } from "./verified";

const WALK = "Sunset walk to the viewpoint";
const NOTE = "By the fountain, blue cap";

const PHONE = {
  viewport: { width: 393, height: 660 },
  hasTouch: true,
  isMobile: true,
};

const card = (page: Page, title: string) =>
  page.getByRole("article", { name: title });

test("E2E-03 someone unverified who presses Join is shown to Verify my ID, passes, comes back and joins", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const spot = quietSpot();
  await publish(browser, [{ title: WALK, at: spot }]);
  const context = await browser.newContext({
    ...PHONE,
    extraHTTPHeaders: connectionAt(spot),
  });
  const page = await context.newPage();
  const secrets = await standInForStripe(page);
  await onboard(page, "Nova");

  await card(page, WALK).getByRole("button", { name: "Verify to join" }).tap();
  const dialog = page.getByRole("dialog", { name: "Joining" });
  await expect(dialog).toBeVisible();
  expect(await seriousIssues(page), "S17").toEqual([]);
  await dialog.getByRole("link", { name: "Verify my ID" }).tap();
  await takeCheck(page, secrets, "Start", "verified");
  await expect(heading(page, "Your ID is verified")).toBeVisible();
  await expect(page.getByText("ID verified", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Back to the activity" }).tap();
  await expect(heading(page, WALK)).toBeVisible();
  await page.getByRole("button", { name: "Join", exact: true }).tap();
  await expect(
    page.getByRole("heading", { name: "Meeting point" }),
  ).toBeVisible();
  await context.close();
});

test("E2E-05 an activity whose last place goes while someone looks: joining is refused, and it shows Full", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const spot = quietSpot();
  const { ids } = await publish(browser, [
    { title: WALK, at: spot, spaces: 1 },
  ]);
  const newPage = async () => {
    const context = await browser.newContext({
      extraHTTPHeaders: connectionAt(spot),
    });
    const page = await context.newPage();
    await becomeVerified(page);
    return page;
  };
  const [late, quick] = await Promise.all([newPage(), newPage()]);
  await late.goto("/?view=feed");
  const join = card(late, WALK).getByRole("button", { name: "Join" });
  await expect(join).toBeEnabled();
  await callAs(quick, "join_activity", { activity_id: ids[0] });

  await join.click();
  await expect(late.getByRole("status")).toContainText([
    "This activity is full",
  ]);
  const full = late.getByRole("button", { name: "This activity is full" });
  await expect(full).toBeDisabled();
  await late.reload();
  await expect(
    card(late, WALK).getByText("Full", { exact: true }),
  ).toBeVisible();
  await expect(full).toBeDisabled();
  await late.goto(`/activities/${ids[0]}`);
  await expect(heading(late, WALK)).toBeVisible();
  await expect(full).toBeDisabled();
  await Promise.all([late.context().close(), quick.context().close()]);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`E2E-25 E2E-06 joining from a card and undoing it, then from the activity's page, sees where to meet, finds it in Your plans and leaves, with no critical or serious axe issues (${colorScheme})`, async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const spot = quietSpot();
    // Somewhere in the spot's square kilometre that no public point is.
    const exact = {
      lat: Number((spot.lat + 0.00123).toFixed(5)),
      lng: Number((spot.lng + 0.00123).toFixed(5)),
    };
    const { ids, host } = await publish(browser, [
      { title: WALK, at: spot },
      { title: "Quiz night", at: exact, note: NOTE },
    ]);
    const context = await browser.newContext({
      ...PHONE,
      colorScheme,
      extraHTTPHeaders: connectionAt(spot),
    });
    const page = await context.newPage();
    const violations = await cspViolations(page);
    const askedOfMapbox = await standInForMapbox(page);
    await becomeVerified(page);
    await page.goto("/");

    // The switch says which view is on once the page is running, and only then do keys work.
    await expect(
      page.getByRole("button", { name: "Feed", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("PageDown");
    const quiz = card(page, "Quiz night");
    await expect(quiz).toBeInViewport({ ratio: 0.9 });
    await quiz.getByRole("button", { name: "Join" }).tap();
    await expect(quiz.getByText("1 going")).toBeVisible();
    expect(await seriousIssues(page), "Joined · Undo").toEqual([]);
    await page.getByRole("button", { name: "Undo" }).tap();
    await expect(quiz.getByText("0 going")).toBeVisible();
    await expect(quiz.getByRole("button", { name: "Join" })).toBeEnabled();

    // Nothing the server sends for the page has the exact point or the note.
    await quiz.getByRole("link", { name: "Quiz night" }).tap();
    await expect(page).toHaveURL(`/activities/${ids[1]}`);
    await expect(heading(page, "Quiz night")).toBeVisible();
    const sent = await (await page.request.get(page.url())).text();
    expect(sent).toContain("Quiz night");
    for (const secret of [String(exact.lat), String(exact.lng), NOTE])
      expect(sent).not.toContain(secret);
    expect(await seriousIssues(page), "S10").toEqual([]);

    await page.getByRole("button", { name: "Join", exact: true }).tap();
    await expect(page.getByText(NOTE)).toBeVisible();
    await expect(
      page.getByRole("listitem").getByText("Ana (you)"),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Directions" }),
    ).toHaveAttribute(
      "href",
      `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${exact.lat},${exact.lng}`)}`,
    );
    expect(await storedIn(page), "NF-PRIV-03 before agreeing").toEqual([]);
    expect(askedOfMapbox, "NF-PRIV-03 before agreeing").toEqual([]);
    await page.getByRole("button", { name: "Agree and show the map" }).tap();
    await expect(page.getByLabel("Mapbox homepage")).toBeVisible();
    expect(await seriousIssues(page), "S19").toEqual([]);

    const hostsPage = await (
      await browser.newContext({ storageState: host })
    ).newPage();
    await hostsPage.goto(`/activities/${ids[1]}`);
    const goingToHost = hostsPage.getByRole("listitem").getByText("Ana");
    await expect(goingToHost).toBeVisible();

    // Back on the feed, it's at the card they opened, which says they've joined.
    await page.goBack();
    await expect(quiz).toBeInViewport({ ratio: 0.9 });
    await expect(quiz.getByText("Joined", { exact: true })).toBeVisible();

    await page.getByRole("link", { name: "Plans" }).tap();
    await expect(heading(page, "Your plans")).toBeVisible();
    expect(await seriousIssues(page), "S28").toEqual([]);
    await page.getByRole("link", { name: "Quiz night" }).tap();
    await page.getByRole("button", { name: "Leave this activity" }).tap();
    const question = page.getByRole("dialog", { name: "Leaving" });
    await expect(question).toContainText("Leave Quiz night?");
    expect(await seriousIssues(page), "S22").toEqual([]);
    await question.getByRole("button", { name: "Leave" }).tap();
    await expect(
      page.getByRole("button", { name: "Join", exact: true }),
    ).toBeEnabled();
    await expect(page.getByText(NOTE)).toBeHidden();
    await expect(page.getByRole("link", { name: "Directions" })).toBeHidden();

    await hostsPage.reload();
    await expect(hostsPage.getByText("Nobody has joined yet.")).toBeVisible();
    await expect(hostsPage.getByText("6 spaces left")).toBeVisible();
    await hostsPage.context().close();

    await page.getByRole("link", { name: "Plans" }).tap();
    await expect(
      page.getByRole("heading", { name: "Nothing planned yet" }),
    ).toBeVisible();
    expect(await seriousIssues(page), "S28 with nothing planned").toEqual([]);
    expect(violations).toEqual([]);
    await context.close();
  });
}
