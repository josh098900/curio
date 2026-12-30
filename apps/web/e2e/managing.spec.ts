// A host changing an activity and then cancelling it, on the local stack (S26, S27), and what someone
// going and someone who isn't see of each (S10, S19, S28).
import { expect, test } from "@playwright/test";
import { callAs, publish, quietSpot } from "./activities";
import {
  cspViolations,
  heading,
  onboard,
  PHONE,
  seriousIssues,
  tabTo,
  tomorrowAt,
} from "./support";
import { becomeVerified } from "./verified";

const QUIZ = "Quiz night";
const REASON = "The bar has flooded.";

for (const colorScheme of ["light", "dark"] as const) {
  test(`E2E-27 a host moves an activity's time by keyboard, then cancels it with a reason: the person going sees both, and someone who isn't sees only that it's cancelled, with no critical or serious axe issues (${colorScheme})`, async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const {
      ids: [id],
      host,
    } = await publish(browser, [{ title: QUIZ, at: quietSpot() }]);
    const newPage = async (options = {}) =>
      (await browser.newContext({ colorScheme, ...options })).newPage();
    const [hosting, going, looking] = await Promise.all([
      newPage({ storageState: host }),
      newPage(PHONE),
      newPage(PHONE),
    ]);
    const violations = await cspViolations(hosting);
    await Promise.all([becomeVerified(going), onboard(looking, "Nova")]);
    await callAs(going, "join_activity", { activity_id: id });
    const itsPage = `/activities/${id}`;

    await hosting.goto(itsPage);
    await expect(heading(hosting, QUIZ)).toBeVisible();
    expect(await seriousIssues(hosting), "S19 for the host").toEqual([]);
    await tabTo(hosting, hosting.getByRole("link", { name: "Edit" }));
    await hosting.keyboard.press("Enter");
    await expect(heading(hosting, "Edit activity")).toBeVisible();
    await expect(hosting.getByLabel("Title")).toHaveValue(QUIZ);
    await expect(hosting.getByText(/^1 going now\./)).toBeVisible();
    // Reykjavik's time, wherever the pin and the host's own device are.
    await expect(
      hosting.getByText("Reykjavik time, as you chose"),
    ).toBeVisible();
    expect(await seriousIssues(hosting), "S26").toEqual([]);

    const saveChanges = hosting.getByRole("button", { name: "Save changes" });
    await tabTo(hosting, hosting.getByLabel("Starts"));
    await hosting.getByLabel("Starts").fill(tomorrowAt("19:30"));
    await tabTo(hosting, saveChanges);
    await hosting.keyboard.press("Enter");
    await expect(hosting.getByText("End after the start.")).toBeVisible();
    await expect(hosting.getByLabel("Ends")).toBeFocused();
    expect(await seriousIssues(hosting), "S26 with an error").toEqual([]);
    await hosting.getByLabel("Ends").fill(tomorrowAt("21:30"));
    await tabTo(hosting, saveChanges);
    await hosting.keyboard.press("Enter");
    await expect(hosting.getByText("Your changes are saved")).toBeVisible();
    await expect(hosting).toHaveURL(itsPage);
    await expect(
      hosting.getByText("7:30 pm to 9:30 pm, Reykjavik time"),
    ).toBeVisible();

    await going.goto("/plans");
    await expect(going.getByText("Time changed")).toBeVisible();
    expect(await seriousIssues(going), "S28, time changed").toEqual([]);
    await going.getByRole("link", { name: QUIZ }).tap();
    await expect(going.getByText(/^Time changed\. It's now/)).toBeVisible();
    expect(await seriousIssues(going), "S19, time changed").toEqual([]);
    await looking.goto(itsPage);
    await expect(heading(looking, QUIZ)).toBeVisible();
    await expect(looking.getByText(/^Time changed/)).toBeHidden();

    await tabTo(
      hosting,
      hosting.getByRole("button", { name: "Cancel activity" }),
    );
    await hosting.keyboard.press("Enter");
    const question = hosting.getByRole("dialog", { name: "Cancelling" });
    await expect(question).toContainText(`Cancel ${QUIZ}?`);
    await expect(question).toContainText("The 1 person going will be told.");
    expect(await seriousIssues(hosting), "S27").toEqual([]);
    await tabTo(hosting, question.getByLabel(/^Reason/));
    await hosting.keyboard.type(REASON);
    await tabTo(
      hosting,
      question.getByRole("button", { name: "Cancel activity" }),
    );
    await hosting.keyboard.press("Enter");
    await expect(
      hosting.getByText("This activity was cancelled."),
    ).toBeVisible();
    await expect(hosting.getByRole("article")).toBeFocused();
    await expect(hosting.getByRole("link", { name: "Edit" })).toBeHidden();

    await going.reload();
    await expect(going.getByText(REASON)).toBeVisible();
    await expect(going.getByRole("link", { name: "Directions" })).toBeHidden();
    expect(await seriousIssues(going), "S19, cancelled").toEqual([]);
    await looking.reload();
    await expect(
      looking.getByText("This activity was cancelled."),
    ).toBeVisible();
    // Nor is the reason in anything the server sent them.
    const sent = await (await looking.request.get(itsPage)).text();
    expect(sent).toContain(QUIZ);
    expect(sent).not.toContain(REASON);

    await hosting.goto(`${itsPage}/edit`);
    await expect(heading(hosting, "This can't be changed now")).toBeVisible();
    expect(await seriousIssues(hosting), "S26, cancelled").toEqual([]);
    expect(violations).toEqual([]);
    await Promise.all(
      [hosting, going, looking].map((page) => page.context().close()),
    );
  });
}
