// S28 Your plans (WEB-UI-26). The database decides what's in it and in what order, and its own tests
// cover that.
import type { Plan } from "@curio/contracts";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NOW, pinTheClock } from "../../../test/fake-supabase";
import type { Standing } from "@/shared/ui/VerifyFirst";
import { YourPlans } from "./YourPlans";

/** An hour in Lisbon this evening, that the person has joined. */
const walk: Plan = {
  id: "walk",
  title: "Sunset walk",
  category: "outdoors",
  starts_at: "2027-01-10T19:30:00+00:00",
  ends_at: "2027-01-10T20:30:00+00:00",
  timezone: "Europe/Lisbon",
  area_label: "Alfama",
  host_name: "Hal",
  hostel_name: null,
  status: "scheduled",
  joined_count: 4,
  hosting: false,
  time_changed: false,
};
const on = (day: string, plan: Partial<Plan>): Plan => ({
  ...walk,
  id: plan.title!,
  starts_at: `${day}T10:00:00+00:00`,
  ends_at: `${day}T11:00:00+00:00`,
  ...plan,
});

const show = (plans: Plan[], standing: Standing = "verified") =>
  render(
    <YourPlans plans={plans} standing={standing} readAt={NOW.getTime()} />,
  );
const tab = (name: string) => screen.getByRole("tab", { name });
const titles = () =>
  screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const days = () =>
  screen.queryAllByRole("heading", { level: 2 }).map((h) => h.textContent);
const row = (title: string) =>
  within(screen.getByRole("heading", { level: 3, name: title }).closest("li")!);

beforeEach(() => pinTheClock());
afterEach(() => {
  vi.useRealTimers();
});

describe("WEB-UI-26 Your plans", () => {
  it("WEB-UI-26 what's to come, soonest first, under the day each is on where it is", () => {
    show([
      on("2027-01-08", { title: "Been to" }),
      walk,
      on("2027-01-13", { title: "Harbour swim", timezone: "Pacific/Auckland" }),
      // The same Wednesday in Lisbon, but already Thursday in Auckland.
      on("2027-01-13", {
        title: "Late coffee",
        timezone: "Pacific/Auckland",
        starts_at: "2027-01-13T12:00:00+00:00",
        ends_at: "2027-01-13T13:00:00+00:00",
      }),
    ]);
    expect(tab("Upcoming")).toHaveAttribute("aria-selected", "true");
    expect(days()).toEqual(["Today", "Wed 13 Jan", "Thu 14 Jan"]);
    expect(titles()).toEqual(["Sunset walk", "Harbour swim", "Late coffee"]);
  });

  it("WEB-UI-26 each says when, where, with whom and how many, and leads to its page", () => {
    show([
      walk,
      on("2027-01-12", {
        title: "Pub quiz",
        hostel_name: "Casa Curiosa Hostel",
      }),
    ]);
    const { getByRole, getByText } = row("Sunset walk");
    expect(getByRole("link", { name: "Sunset walk" })).toHaveAttribute(
      "href",
      "/activities/walk",
    );
    expect(
      getByText("Sun 10 Jan, 7:30 pm to 8:30 pm, Lisbon time"),
    ).toBeVisible();
    expect(getByText("Alfama").parentElement).toHaveTextContent(
      "Alfama, hosted by Hal",
    );
    expect(getByText("4 going")).toBeVisible();
    expect(row("Pub quiz").getByText("Casa Curiosa Hostel")).toBeVisible();
  });

  it("WEB-UI-26 says what the person's part is, and what's become of it", () => {
    show([
      on("2027-01-10", {
        title: "Under way",
        starts_at: "2027-01-10T11:30:00Z",
        ends_at: "2027-01-10T13:00:00Z",
        time_changed: true,
      }),
      on("2027-01-11", { title: "Mine", hosting: true, status: "full" }),
      on("2027-01-12", { title: "Called off", status: "cancelled" }),
      on("2027-01-13", { title: "Moved", time_changed: true }),
    ]);
    expect(row("Under way").getByText("Joined")).toBeVisible();
    expect(row("Under way").getByText("Happening now")).toBeVisible();
    expect(row("Mine").getByText("Hosting")).toBeVisible();
    expect(row("Mine").getByText("Full")).toBeVisible();
    expect(row("Mine").getByText("Alfama").parentElement).toHaveTextContent(
      "Alfama, hosted by you",
    );
    expect(row("Called off").getByText("Cancelled")).toBeVisible();
    expect(row("Moved").getByText("Time changed")).toBeVisible();
    expect(screen.getAllByText("Time changed")).toHaveLength(1);
  });

  it("WEB-UI-26 Past has what's over, latest first, and the arrow keys move between the two", async () => {
    show([
      on("2027-01-07", { title: "First" }),
      on("2027-01-08", { title: "Second" }),
      walk,
    ]);
    await act(async () => fireEvent.click(tab("Past")));
    expect(titles()).toEqual(["Second", "First"]);
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName("Past");
    expect(row("First").getByText("Finished")).toBeVisible();

    await act(async () =>
      fireEvent.keyDown(tab("Past"), { key: "ArrowRight" }),
    );
    expect(tab("Upcoming")).toHaveFocus();
    expect(titles()).toEqual(["Sunset walk"]);
    // Only the tab shown is a stop for the Tab key.
    expect(tab("Past")).toHaveAttribute("tabindex", "-1");
    await act(async () =>
      fireEvent.keyDown(tab("Upcoming"), { key: "ArrowLeft" }),
    );
    expect(tab("Past")).toHaveFocus();
  });

  it("WEB-UI-26 with nothing planned, says so and leads to Discover", async () => {
    show([]);
    expect(
      screen.getByRole("heading", { level: 2, name: "Nothing planned yet" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Find something to do" }),
    ).toHaveAttribute("href", "/");
    await act(async () => fireEvent.click(tab("Past")));
    expect(
      screen.getByRole("heading", { level: 2, name: "Nothing in the past" }),
    ).toBeVisible();
  });

  it("WEB-UI-26 not verified: asks for that first, unless they have plans already", () => {
    const { unmount } = show([], "unverified");
    expect(screen.getByRole("link", { name: "Verify my ID" })).toHaveAttribute(
      "href",
      "/verify?next=%2Fplans",
    );
    expect(
      screen.getByText(
        "Once you're verified, the things you join and host appear here.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("tab")).toBeNull();
    unmount();
    show([walk], "unverified");
    expect(titles()).toEqual(["Sunset walk"]);
  });
});
