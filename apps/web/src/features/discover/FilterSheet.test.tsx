// S14 (WEB-UI-24): choosing filters, and what they do to Discover. The search is a stand-in; the
// action's own test covers what it sends.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  foundNear,
  LISBON,
  manyWalks,
  pageOf,
  sunsetWalk,
} from "../../../test/activities";
import { stubDialogs, stubScreen } from "../../../test/fake-browser";
import { NOW, pinTheClock } from "../../../test/fake-supabase";
import type { NearbyPage } from "@/shared/nearby";
import { findActivities } from "./actions";
import { rememberPlace } from "./memory";
import { Discover } from "./Discover";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  ...(await import("../../../test/fake-browser")),
}));
vi.mock("./actions", () => ({ findActivities: vi.fn() }));

const quizNight = { ...sunsetWalk, id: "quiz", title: "Quiz night" };

/** Discover with filters in its address, which the server searched with a moment ago. */
function openWith(
  filters: string,
  { view = "list", page = pageOf(), viewerId = crypto.randomUUID() } = {},
) {
  const query = new URLSearchParams(`view=${view}&${filters}`);
  history.replaceState(null, "", `/?${query}`);
  render(
    <Discover
      viewerId={viewerId}
      standing="verified"
      start={{
        ...foundNear(LISBON, page),
        filters,
        searchedAt: NOW.getTime() - 1000,
      }}
    />,
  );
}
const answer = (data: NearbyPage) =>
  vi.mocked(findActivities).mockResolvedValue({ ok: true, data });

const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => act(async () => fireEvent.click(button(name)));
const sheet = () => within(screen.getByRole("dialog", { name: "Filters" }));
const options = () => [
  ...sheet().getAllByRole<HTMLInputElement>("radio"),
  ...sheet().getAllByRole<HTMLInputElement>("checkbox"),
];
const nameOf = ({ labels }: HTMLInputElement) => labels![0].textContent;
const choose = (name: string) =>
  fireEvent.click(options().find((option) => nameOf(option) === name)!);
const pickDate = (name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
const chosen = () =>
  options()
    .filter(({ checked }) => checked)
    .map(nameOf);
const titles = () =>
  screen
    .queryAllByRole("article")
    .map((card) => within(card).getByRole("heading").textContent);

beforeEach(() => {
  pinTheClock();
  stubDialogs();
  stubScreen({ wide: false });
  answer(pageOf([quizNight]));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("WEB-UI-24 choosing filters", () => {
  it("WEB-UI-24 changes nothing until Show activities, then searches with them all and keeps them in the address", async () => {
    openWith("");
    await press("Filters");
    expect(chosen()).toEqual(["Any day", "25 km", "Anyone"]);
    choose("Today");
    choose("Outdoors");
    choose("Going out");
    choose("10 km");
    choose("Travellers");
    expect(findActivities).not.toHaveBeenCalled();
    expect(location.search).toBe("?view=list");

    await press("Show activities");
    const filters =
      "when=today&category=going_out&category=outdoors&within=10&host=traveller";
    expect(findActivities).toHaveBeenCalledExactlyOnceWith({
      centre: LISBON.centre,
      filters,
      after: null,
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(location.search).toBe(`?${filters}&view=list`);
    expect(titles()).toEqual(["Quiz night"]);
    expect(screen.getByText(/^Near/)).toHaveTextContent(
      "Near Lisbon, within 10 km",
    );
    expect(screen.getByText("4 filters")).toBeVisible();
  });

  it("WEB-UI-24 a category can be taken back, and none means all", async () => {
    openWith("category=food");
    await press("Filters");
    expect(chosen()).toContain("Food");
    choose("Food");
    await press("Show activities");
    expect(location.search).toBe("?view=list");
  });

  it("WEB-UI-24 takes dates of someone's own, whichever way round", async () => {
    openWith("");
    await press("Filters");
    expect(screen.queryByLabelText("From")).toBeNull();
    choose("Choose dates");
    pickDate("From", "2027-01-15");
    pickDate("To", "2027-01-12");
    await press("Show activities");
    expect(findActivities).toHaveBeenLastCalledWith(
      expect.objectContaining({ filters: "from=2027-01-12&to=2027-01-15" }),
    );

    await press("Filters");
    expect(chosen()).toContain("Choose dates");
    expect(screen.getByLabelText("From")).toHaveValue("2027-01-12");
    expect(screen.getByLabelText("To")).toHaveValue("2027-01-15");
  });

  it("WEB-UI-24 closed without Show activities, leaves them as they were", async () => {
    openWith("");
    await press("Filters");
    choose("Today");
    await press("Close");
    expect(location.search).toBe("?view=list");
    await press("Filters");
    expect(chosen()).toContain("Any day");
  });
});

describe("WEB-UI-24 with filters on", () => {
  it("WEB-UI-24 Show activities with nothing changed leaves nothing extra to go back through", async () => {
    openWith("within=5");
    const pages = history.length;
    await press("Filters");
    await press("Show activities");
    expect(history.length).toBe(pages);
    expect(findActivities).not.toHaveBeenCalled();
  });

  it("WEB-UI-24 an address with filters opens with them, and nothing is searched for twice", async () => {
    openWith("when=week&within=50");
    expect(findActivities).not.toHaveBeenCalled();
    expect(screen.getByText("2 filters")).toBeVisible();
    await press("Filters");
    expect(chosen()).toEqual(["This week", "50 km", "Anyone"]);
  });

  it("WEB-UI-24 Clear all empties the sheet, and Show activities brings everything back", async () => {
    openWith("when=today&host=hostel");
    await press("Filters");
    await press("Clear all");
    expect(chosen()).toEqual(["Any day", "25 km", "Anyone"]);
    expect(location.search).toContain("when=today");
    await press("Show activities");
    expect(location.search).toBe("?view=list");
    expect(findActivities).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ filters: "" }),
    );
  });

  it("WEB-UI-24 Clear takes them all off at once, and the focus has somewhere to go", async () => {
    openWith("within=5");
    expect(screen.getByText("1 filter")).toBeVisible();
    await press("Clear filters");
    expect(location.search).toBe("?view=list");
    expect(screen.queryByText("1 filter")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });

  it("WEB-UI-24 Back undoes the last change, with a search for what's on now", async () => {
    openWith("");
    await press("Filters");
    choose("Food");
    await press("Show activities");
    expect(titles()).toEqual(["Quiz night"]);
    answer(pageOf([sunsetWalk, quizNight]));
    await act(async () => {
      history.back();
      await new Promise((resolve) =>
        addEventListener("popstate", resolve, { once: true }),
      );
    });
    expect(titles()).toEqual([sunsetWalk.title, "Quiz night"]);
    expect(screen.queryByText("1 filter")).toBeNull();
  });

  it("WEB-UI-24 a change searches near the place someone has chosen", async () => {
    const porto = { name: "Porto", centre: { lat: 41.1579, lng: -8.6291 } };
    rememberPlace("ana", porto);
    openWith("", { viewerId: "ana" });
    await press("Filters");
    choose("Food");
    await press("Show activities");
    expect(findActivities).toHaveBeenLastCalledWith({
      centre: porto.centre,
      filters: "category=food",
      after: null,
    });
    expect(location.search).toBe("?category=food&view=list");
  });

  it("WEB-UI-24 the next page keeps them", async () => {
    const walks = manyWalks(3);
    openWith("category=outdoors", { page: pageOf(walks.slice(0, 2), true) });
    answer(pageOf(walks.slice(2)));
    await press("Show more");
    expect(findActivities).toHaveBeenCalledExactlyOnceWith({
      centre: LISBON.centre,
      filters: "category=outdoors",
      after: { starts_at: walks[1].starts_at, id: walks[1].id },
    });
    expect(titles()).toHaveLength(3);
  });

  it("WEB-UI-24 an answer that comes after another change is let go", async () => {
    openWith("");
    let finish!: (page: NearbyPage) => void;
    vi.mocked(findActivities).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = (data) => resolve({ ok: true, data });
      }),
    );
    await press("Filters");
    choose("Food");
    await press("Show activities");
    await press("Filters");
    choose("Chilled");
    await press("Show activities");
    expect(titles()).toEqual(["Quiz night"]);
    await act(async () => finish(pageOf([sunsetWalk])));
    expect(titles()).toEqual(["Quiz night"]);
  });

  it("WEB-UI-24 with nothing found, says the filters may be why, and offers to clear them", async () => {
    openWith("within=1", { page: pageOf([]) });
    const empty = screen
      .getByRole("heading", { name: "Nothing matches your filters" })
      .closest("section")!;
    expect(empty).toHaveTextContent("within 1 km of Lisbon");
    fireEvent.click(
      within(empty).getByRole("button", { name: "Clear filters" }),
    );
    expect(await screen.findByRole("article")).toBeVisible();
    expect(location.search).toBe("?view=list");
  });

  it("WEB-UI-24 the feed's end says it's the end of what matches", () => {
    openWith("within=10", { view: "feed" });
    expect(
      screen.getByText(/every activity within 10 km that matches your filters/),
    ).toBeVisible();
  });
});
