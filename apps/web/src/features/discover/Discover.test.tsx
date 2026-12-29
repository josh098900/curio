// S13 (WEB-UI-21): the list as it opens, every state of a search, and what each row says; and the
// switch between it, the feed and the map (WEB-UI-13), which have tests of their own. The action is a
// stand-in; its own test covers it, and LocationPicker's covers choosing a place.
import { ERROR_MESSAGES, type NearbyActivity } from "@curio/contracts";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { redirect } from "next/navigation";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  foundNear as near,
  LISBON,
  manyWalks,
  pageOf as page,
  sunsetWalk,
} from "../../../test/activities";
import { stubScreen } from "../../../test/fake-browser";
import { NOW, pinTheClock } from "../../../test/fake-supabase";
import { RedirectBoundary } from "../../../test/redirect-boundary";
import { rememberChange } from "@/shared/changes";
import type { NearbyPage, SearchPlace } from "@/shared/nearby";
import { findActivities } from "./actions";
import { Discover } from "./Discover";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  ...(await import("../../../test/fake-browser")),
}));
vi.mock("./actions", () => ({ findActivities: vi.fn() }));
const mapArrives = vi.hoisted(() => vi.fn());
vi.mock("./PinMap", () => {
  mapArrives();
  return {
    default: ({ activities }: { activities: NearbyActivity[] }) => (
      <p>{activities.length} on the map</p>
    ),
  };
});
/** What the stand-in picker gives when its button is pressed. */
let picked: SearchPlace;
vi.mock("./LocationPicker", () => ({
  LocationPicker: ({
    onChoose,
    onClose,
  }: {
    onChoose: (place: SearchPlace) => void;
    onClose: () => void;
  }) => (
    <button
      onClick={() => {
        onChoose(picked);
        onClose();
      }}
    >
      Use this place
    </button>
  ),
}));

const PORTO = { name: "Porto", centre: { lat: 41.1579, lng: -8.6291 } };

/** A new viewer each time, so no test finds the place another chose. */
const open = (
  start: ReturnType<typeof near> | null,
  viewerId: string = crypto.randomUUID(),
) =>
  render(<Discover viewerId={viewerId} standing="verified" start={start} />, {
    wrapper: RedirectBoundary,
  });
const openWith = (activities: NearbyActivity[], more = false) =>
  open(near(LISBON, page(activities, more)));

const press = (name: string) =>
  act(async () => fireEvent.click(screen.getByRole("button", { name })));
async function choose(place: SearchPlace) {
  picked = place;
  await press("Change area");
  await press("Use this place");
}
const answer = (data: NearbyPage) =>
  vi.mocked(findActivities).mockResolvedValue({ ok: true, data });
const row = (title = sunsetWalk.title) =>
  within(screen.getByRole("article", { name: title }));

beforeEach(() => {
  pinTheClock();
  history.replaceState(null, "", "/?view=list");
  stubScreen({ wide: false });
  answer(page());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("WEB-UI-21 Discover as it opens", () => {
  it("WEB-UI-21 lists what's near where the connection is, and says that's a guess", () => {
    openWith([sunsetWalk]);
    expect(
      screen.getByRole("heading", { level: 1, name: "Discover" }),
    ).toBeVisible();
    expect(screen.getByText(/^Near/)).toHaveTextContent(
      "Near Lisbon, within 25 km",
    );
    expect(screen.getByText(/^A guess/)).toBeVisible();
    expect(screen.getByRole("article")).toBeVisible();
    // The server had already searched.
    expect(findActivities).not.toHaveBeenCalled();
  });

  it("WEB-UI-21 opened again without leaving it, shows what's there now, still as a guess", () => {
    const { rerender } = openWith([]);
    const later = { ...near(LISBON), searchedAt: NOW.getTime() + 1 };
    rerender(<Discover viewerId="ana" standing="verified" start={later} />);
    expect(screen.getByRole("article")).toBeVisible();
    expect(screen.getByText(/^A guess/)).toBeVisible();
  });

  it("WEB-UI-21 asks for a place when the connection's isn't known", async () => {
    open(null);
    expect(
      screen.getByRole("heading", { name: "Where are you?" }),
    ).toBeVisible();
    picked = PORTO;
    await press("Choose a place");
    await press("Use this place");
    expect(screen.getByRole("article")).toBeVisible();
  });
});

describe("WEB-UI-21 what a row says", () => {
  it("WEB-UI-21 what someone needs to decide, before names or faces of those going", () => {
    openWith([sunsetWalk]);
    const { getByText, getByRole } = row();
    expect(
      getByRole("heading", { level: 3, name: sunsetWalk.title }),
    ).toBeVisible();
    expect(
      getByText("Sun 10 Jan, 7:30 pm to 9:00 pm, Lisbon time"),
    ).toBeVisible();
    expect(getByText("Outdoors")).toBeVisible();
    expect(getByText("Alfama").parentElement).toHaveTextContent(
      "Alfama, 800 m away",
    );
    expect(getByText("Hal").parentElement).toHaveTextContent("Hosted by Hal");
    expect(getByText("ID verified")).toBeVisible();
    expect(getByText("4 going")).toBeVisible();
    expect(getByText("2 spaces left")).toBeVisible();
    expect(getByText("Ages 18–24, 25–34, 55+")).toBeVisible();
    expect(getByRole("link", { name: sunsetWalk.title })).toHaveAttribute(
      "href",
      `/activities/${sunsetWalk.id}`,
    );
  });

  it("WEB-UI-21 names the hostel in place of whoever posted for it", () => {
    openWith([
      { ...sunsetWalk, hostel_id: "h1", hostel_name: "Casa Curiosa Hostel" },
    ]);
    const { getByText, queryByText } = row();
    expect(getByText("Casa Curiosa Hostel")).toBeVisible();
    expect(getByText("Verified hostel")).toBeVisible();
    expect(queryByText("Hal")).toBeNull();
    expect(queryByText("ID verified")).toBeNull();
  });

  it("WEB-UI-21 one space left, or none and Full", () => {
    openWith([
      { ...sunsetWalk, spaces_left: 1 },
      {
        ...sunsetWalk,
        id: "full",
        title: "Quiz night",
        status: "full",
        spaces_left: 0,
      },
    ]);
    expect(row().getByText("1 space left")).toBeVisible();
    expect(row("Quiz night").getByText("Full")).toBeVisible();
    expect(row("Quiz night").queryByText(/left/)).toBeNull();
  });

  it("WEB-UI-21 whether the viewer hosts it or is going", () => {
    open(
      near(
        LISBON,
        page([
          { ...sunsetWalk, host_id: "me" },
          { ...sunsetWalk, id: "2", title: "Quiz night", has_joined: true },
        ]),
      ),
      "me",
    );
    expect(row().getByText("Hosting")).toBeVisible();
    expect(row().getByText("you").parentElement).toHaveTextContent(
      "Hosted by you",
    );
    expect(row("Quiz night").getByText("Joined")).toBeVisible();
  });

  it("WEB-UI-21 nothing about ages while nobody going has a band", () => {
    openWith([{ ...sunsetWalk, joined_count: 0, age_bands: {} }]);
    expect(row().getByText("0 going")).toBeVisible();
    expect(row().queryByText(/^Ages/)).toBeNull();
  });
});

describe("WEB-UI-21 when activities are", () => {
  const startingAt = (
    title: string,
    starts_at: string,
    timezone = "Europe/Lisbon",
  ) => ({ ...sunsetWalk, id: title, title, starts_at, timezone });

  it("WEB-UI-21 groups them by day where each one is, leaving out the days with none", () => {
    openWith([
      startingAt("This evening", "2027-01-10T19:30:00Z"),
      startingAt("Late in Lisbon", "2027-01-10T23:30:00Z"),
      startingAt("Late in Madrid", "2027-01-10T23:30:00Z", "Europe/Madrid"),
      startingAt("Just after midnight", "2027-01-11T00:30:00Z"),
      startingAt("In six days", "2027-01-16T10:00:00Z"),
      startingAt("In a week", "2027-01-17T10:00:00Z"),
    ]);
    const groups = screen.getAllByRole("region").map((group) => ({
      day: within(group).getByRole("heading", { level: 2 }).textContent,
      titles: within(group)
        .getAllByRole("heading", { level: 3 })
        .map(({ textContent }) => textContent),
    }));
    expect(groups).toEqual([
      { day: "Today", titles: ["This evening", "Late in Lisbon"] },
      { day: "Tomorrow", titles: ["Late in Madrid", "Just after midnight"] },
      { day: "This week", titles: ["In six days"] },
      { day: "Later", titles: ["In a week"] },
    ]);
  });

  it("WEB-UI-21 says how soon one starts from three hours before, and drops it once it has", () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    openWith([
      startingAt("Soon", "2027-01-10T12:01:00Z"),
      startingAt("In three hours", "2027-01-10T15:00:00Z"),
      startingAt("Later on", "2027-01-10T15:02:00Z"),
    ]);
    expect(row("Soon").getByText("Starts in 1 min")).toBeVisible();
    expect(row("In three hours").getByText("Starts in 3 hours")).toBeVisible();
    expect(row("Later on").queryByText(/^Starts in/)).toBeNull();
    act(() => void vi.advanceTimersByTime(60_000));
    expect(screen.queryByRole("article", { name: "Soon" })).toBeNull();
    expect(
      row("In three hours").getByText("Starts in 2 hours 59 min"),
    ).toBeVisible();
  });
});

describe("WEB-UI-21 searching somewhere else", () => {
  it("WEB-UI-21 shows it's loading, then what's there, and says how many", async () => {
    openWith([sunsetWalk]);
    let finish!: (data: NearbyPage) => void;
    vi.mocked(findActivities).mockReturnValue(
      new Promise((resolve) => {
        finish = (data) => resolve({ ok: true, data });
      }),
    );
    await choose(PORTO);
    expect(findActivities).toHaveBeenCalledExactlyOnceWith({
      centre: PORTO.centre,
      filters: "",
      after: null,
    });
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Discover" })).toHaveFocus();
    expect(screen.queryByRole("article")).toBeNull();
    expect(screen.queryByText(/^A guess/)).toBeNull();

    await act(async () => finish(page(manyWalks(2))));
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(screen.getByText("2 activities near Porto")).toHaveAttribute(
      "role",
      "status",
    );
  });

  it("WEB-UI-21 with nothing there, offers another area or creating one", async () => {
    openWith([sunsetWalk]);
    answer(page([]));
    await choose(PORTO);
    const empty = screen
      .getByRole("heading", { level: 2, name: "Nothing on near you yet" })
      .closest("section")!;
    expect(empty).toHaveTextContent(
      "There's nothing within 25 km of Porto yet.",
    );
    expect(
      within(empty).getByRole("button", { name: "Change area" }),
    ).toBeVisible();
    expect(
      within(empty).getByRole("link", { name: "Create one" }),
    ).toHaveAttribute("href", "/create");
  });

  it.each([
    [
      "refused",
      () =>
        vi.mocked(findActivities).mockResolvedValue({
          ok: false,
          code: "UNAVAILABLE",
          message: ERROR_MESSAGES.UNAVAILABLE,
          fields: {},
        }),
    ],
    [
      "never answered",
      () =>
        vi.mocked(findActivities).mockRejectedValue(new TypeError("offline")),
    ],
  ])(
    "WEB-UI-21 a search %s says so, and can be tried again",
    async (_, fail) => {
      openWith([sunsetWalk]);
      fail();
      await choose(PORTO);
      expect(screen.getByRole("alert")).toHaveTextContent(
        ERROR_MESSAGES.UNAVAILABLE,
      );
      answer(page());
      await press("Try again");
      expect(findActivities).toHaveBeenLastCalledWith({
        centre: PORTO.centre,
        filters: "",
        after: null,
      });
      expect(screen.getByRole("article")).toBeVisible();
    },
  );

  it("WEB-UI-21 signed out, a search lets the action send the browser to sign in", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(findActivities).mockImplementation(async () =>
      redirect("/sign-in"),
    );
    openWith([sunsetWalk]);
    await choose(PORTO);
    expect(screen.getByText("Leaving")).toBeInTheDocument();
  });

  it("WEB-UI-21 back on Discover, searches the place chosen before again, for whoever chose it", async () => {
    const start = near(LISBON);
    const { unmount } = open(start, "ana");
    await choose(PORTO);
    unmount();

    const returned = open(start, "ana");
    await waitFor(() => expect(findActivities).toHaveBeenCalledTimes(2));
    expect(screen.getByText(/^Near/)).toHaveTextContent("Near Porto");
    returned.unmount();

    open(start, "someone else");
    expect(screen.getByText(/^Near/)).toHaveTextContent("Near Lisbon");
    expect(findActivities).toHaveBeenCalledTimes(2);
  });

  it("WEB-UI-21 back after joining or leaving something, searches again rather than show how it was", async () => {
    const start = { ...near(LISBON), searchedAt: NOW.getTime() - 1000 };
    answer(page([{ ...sunsetWalk, has_joined: true }]));
    rememberChange();
    open(start);
    expect(await screen.findByText("Joined")).toBeVisible();
  });
});

describe("WEB-UI-21 a long list", () => {
  const walks = manyWalks(3);

  it("WEB-UI-21 Show more adds the next page, and takes the focus to the first of it", async () => {
    openWith(walks.slice(0, 2), true);
    answer(page(walks.slice(2)));
    await press("Show more");
    expect(findActivities).toHaveBeenCalledExactlyOnceWith({
      centre: LISBON.centre,
      filters: "",
      after: { starts_at: walks[1].starts_at, id: walks[1].id },
    });
    expect(screen.getAllByRole("article")).toHaveLength(3);
    expect(screen.getByRole("article", { name: "Walk 3" })).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("WEB-UI-21 keeps the list when the next page fails, to try again", async () => {
    openWith(walks.slice(0, 2), true);
    vi.mocked(findActivities).mockRejectedValue(new TypeError("offline"));
    await press("Show more");
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(screen.getByRole("alert")).toHaveTextContent(
      ERROR_MESSAGES.UNAVAILABLE,
    );
    answer(page(walks.slice(2)));
    await press("Show more");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getAllByRole("article")).toHaveLength(3);
  });
});

describe("WEB-UI-13 the switch between the feed, the map and the list", () => {
  const shown = () => ({
    feed: screen.queryByRole("feed") !== null,
    list: screen.queryByRole("region", { name: "Today" }) !== null,
  });
  const inSwitch = (name: string) =>
    within(screen.getByRole("group", { name: "View" })).getByRole("button", {
      name,
    });

  it.each([
    ["phones open on the feed", false, { feed: true, list: false }],
    ["desktops open on the list", true, { feed: false, list: true }],
  ])("WEB-UI-13 %s", (_, wide, expected) => {
    history.replaceState(null, "", "/");
    stubScreen({ wide });
    openWith([sunsetWalk]);
    expect(shown()).toEqual(expected);
    expect(inSwitch("Feed")).toHaveAttribute("aria-pressed", String(!wide));
    expect(inSwitch("List")).toHaveAttribute("aria-pressed", String(wide));
  });

  it("WEB-UI-13 the server, which can't know the screen, sends both and marks neither", () => {
    history.replaceState(null, "", "/");
    const html = renderToString(
      <Discover
        viewerId={crypto.randomUUID()}
        standing="verified"
        start={near(LISBON)}
      />,
    );
    const { body } = new DOMParser().parseFromString(html, "text/html");
    document.body.replaceChildren(...body.children);
    expect(shown()).toEqual({ feed: true, list: true });
    expect(inSwitch("Feed")).toHaveAttribute("aria-pressed", "false");
    expect(inSwitch("List")).toHaveAttribute("aria-pressed", "false");
    document.body.replaceChildren();
  });

  it("WEB-UI-05 the map's code comes only when the map is opened", async () => {
    openWith([sunsetWalk]);
    await press("Feed");
    expect(mapArrives).not.toHaveBeenCalled();
    await press("Map");
    expect(mapArrives).toHaveBeenCalledOnce();
    expect(location.search).toBe("?view=map");
    expect(inSwitch("Map")).toHaveAttribute("aria-pressed", "true");
    expect(shown()).toEqual({ feed: false, list: false });
  });

  it("WEB-UI-13 all three show the same activities, those loaded since included", async () => {
    const walks = manyWalks(3);
    openWith(walks.slice(0, 2), true);
    answer(page(walks.slice(2)));
    await press("Show more");
    await press("Feed");
    expect(
      screen
        .getAllByRole("article")
        .map((card) => within(card).getByRole("heading").textContent),
    ).toEqual(["Walk 1", "Walk 2", "Walk 3"]);
    await press("Map");
    expect(screen.getByText("3 on the map")).toBeVisible();
    expect(findActivities).toHaveBeenCalledOnce();
  });

  it("WEB-UI-13 keeps the view in the address, so Back and a reload return to it", async () => {
    stubScreen({ wide: true });
    const { unmount } = openWith([sunsetWalk]);
    await press("Feed");
    expect(location.search).toBe("?view=feed");
    expect(shown().feed).toBe(true);
    unmount();

    openWith([sunsetWalk]);
    expect(shown()).toEqual({ feed: true, list: false });
    history.back();
    await waitFor(() => expect(shown()).toEqual({ feed: false, list: true }));
  });

  it("WEB-UI-13 a switch of view keeps the filters, and searches for nothing", async () => {
    history.replaceState(null, "", "/?view=list&when=today&within=10");
    open({ ...near(LISBON), filters: "when=today&within=10" });
    for (const view of ["Feed", "Map", "List"]) {
      await press(view);
      expect(screen.getByText("2 filters")).toBeVisible();
      expect(location.search).toBe(
        `?view=${view.toLowerCase()}&when=today&within=10`,
      );
    }
    expect(findActivities).not.toHaveBeenCalled();
  });

  it("WEB-UI-13 pressing the view already shown adds nothing to go back through", async () => {
    openWith([sunsetWalk]);
    const entries = history.length;
    await press("List");
    expect(history.length).toBe(entries);
  });

  it("WEB-UI-13 an address naming no such view opens as it would without one", () => {
    history.replaceState(null, "", "/?view=globe");
    openWith([sunsetWalk]);
    expect(shown().feed).toBe(true);
  });
});
