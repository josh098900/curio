// S09 (WEB-UI-11): the feed, opened through Discover. jsdom lays nothing out, so each card is given
// a screen of its own here; the journeys check the snapping and the sizes in a real browser.
import { ERROR_MESSAGES, type NearbyActivity } from "@curio/contracts";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  foundNear,
  LISBON,
  manyWalks,
  pageOf,
  sunsetWalk,
} from "../../../test/activities";
import { pinTheClock } from "../../../test/fake-supabase";
import { stubScreen } from "../../../test/fake-browser";
import type { NearbyPage } from "@/shared/nearby";
import { findActivities, joinActivity } from "./actions";
import { Discover } from "./Discover";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  ...(await import("../../../test/fake-browser")),
}));
vi.mock("./actions", () => ({
  findActivities: vi.fn(),
  joinActivity: vi.fn(),
}));

const SCREEN = 600;
const cards = () => [...document.querySelectorAll("[data-card]")];
/** The card on screen, by its place among them. */
let shown: number;
const scrolledTo = vi.fn();
/** Tells the feed its end is coming up. */
let nearTheEnd: () => void;

class FakeObserver {
  constructor(private notify: IntersectionObserverCallback) {}
  observe() {
    nearTheEnd = () =>
      this.notify(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      );
  }
  disconnect() {
    nearTheEnd = () => {};
  }
}

const open = (
  activities: NearbyActivity[],
  more = false,
  place = LISBON,
  viewerId = "ana",
) =>
  render(
    <Discover
      viewerId={viewerId}
      standing="verified"
      start={foundNear(place, pageOf(activities, more))}
    />,
  );
const card = (title: string) =>
  within(screen.getByRole("article", { name: title }));
const pressOn = (title: string, name: string) =>
  act(async () => fireEvent.click(card(title).getByRole("button", { name })));
const pressKey = (key: string, options = {}) =>
  act(async () => fireEvent.keyDown(document.body, { key, ...options }));
/** The next page, held until it's let through. */
function holdNextPage() {
  let finish!: (page: NearbyPage) => void;
  vi.mocked(findActivities).mockReturnValue(
    new Promise((resolve) => {
      finish = (data) => resolve({ ok: true, data });
    }),
  );
  return (page: NearbyPage) => act(async () => finish(page));
}

beforeEach(() => {
  pinTheClock();
  history.replaceState(null, "", "/?view=feed");
  stubScreen({ wide: false });
  shown = 0;
  nearTheEnd = () => {};
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  Element.prototype.scrollIntoView = function (how) {
    shown = cards().indexOf(this);
    scrolledTo(shown, how);
  };
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const position = cards().indexOf(this);
      const top = position < 0 ? 0 : (position - shown) * SCREEN;
      return { top, bottom: top + SCREEN, height: SCREEN } as DOMRect;
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe("WEB-UI-11 the feed's cards", () => {
  it("WEB-UI-11 each is an article with its place in the set", () => {
    open(manyWalks(3));
    const articles = within(screen.getByRole("feed")).getAllByRole("article");
    expect(
      articles.map((article) => [
        article.getAttribute("aria-posinset"),
        article.getAttribute("aria-setsize"),
      ]),
    ).toEqual([
      ["1", "3"],
      ["2", "3"],
      ["3", "3"],
    ]);
  });

  it("WEB-UI-11 the set's size is unknown while more are to come", () => {
    open(manyWalks(2), true);
    expect(screen.getAllByRole("article")[0]).toHaveAttribute(
      "aria-setsize",
      "-1",
    );
  });

  it("WEB-UI-11 says what someone needs to decide, before names or faces of those going", () => {
    open([sunsetWalk]);
    const { getByRole, getByText } = card(sunsetWalk.title);
    expect(
      getByRole("heading", { level: 2, name: sunsetWalk.title }),
    ).toBeVisible();
    expect(getByText("Alfama").parentElement).toHaveTextContent(
      "Today in Alfama, 800 m away",
    );
    expect(
      getByText("Sun 10 Jan, 7:30 pm to 9:00 pm, Lisbon time"),
    ).toBeVisible();
    expect(getByText("Outdoors")).toBeVisible();
    expect(getByText("4 going").parentElement).toHaveTextContent(
      "4 going, 2 spaces left",
    );
    expect(getByText(/^Ages/)).toHaveTextContent("Ages 18–24, 25–34, 55+");
    expect(getByText("Hal").parentElement).toHaveTextContent("Hosted by Hal");
    expect(getByText("ID verified")).toBeVisible();
  });

  it("WEB-UI-11 says when it's full, starts soon, or is the viewer's own or joined", () => {
    open([
      { ...sunsetWalk, starts_at: "2027-01-10T12:25:00Z" },
      {
        ...sunsetWalk,
        id: "full",
        title: "Quiz night",
        status: "full",
        spaces_left: 0,
        has_joined: true,
      },
      { ...sunsetWalk, id: "mine", title: "Morning run", host_id: "ana" },
    ]);
    expect(card(sunsetWalk.title).getByText("Starts in 25 min")).toBeVisible();
    expect(card("Quiz night").getByText("Full")).toBeVisible();
    expect(card("Quiz night").getByText("Joined")).toBeVisible();
    expect(card("Quiz night").queryByText(/left/)).toBeNull();
    expect(card("Morning run").getByText("Hosting")).toBeVisible();
    expect(card("Morning run").getByText("you")).toBeVisible();
  });

  it("WEB-UI-11 names the hostel in place of whoever posted for it", () => {
    open([
      { ...sunsetWalk, hostel_id: "h1", hostel_name: "Casa Curiosa Hostel" },
    ]);
    const { getByText, queryByText } = card(sunsetWalk.title);
    expect(getByText("Casa Curiosa Hostel")).toBeVisible();
    expect(getByText("Verified hostel")).toBeVisible();
    expect(queryByText("Hal")).toBeNull();
  });
});

describe("WEB-UI-12 a card's next step", () => {
  beforeEach(() => {
    vi.mocked(joinActivity).mockResolvedValue({ ok: true, data: undefined });
  });

  it("WEB-UI-12 its title leads to the activity's page", () => {
    open([sunsetWalk]);
    expect(
      card(sunsetWalk.title).getByRole("link", { name: sunsetWalk.title }),
    ).toHaveAttribute("href", `/activities/${sunsetWalk.id}`);
  });

  it("WEB-UI-12 Join joins from the card, which counts them in", async () => {
    open([sunsetWalk]);
    await pressOn(sunsetWalk.title, "Join");
    const { getByRole, getByText } = card(sunsetWalk.title);
    expect(getByText("5 going").parentElement).toHaveTextContent(
      "5 going, 1 space left",
    );
    expect(getByText("Joined")).toBeVisible();
    expect(getByRole("link", { name: "See the meeting point" })).toBeVisible();
  });

  it("WEB-UI-12 joining while the next page loads keeps both", async () => {
    const walks = manyWalks(3);
    open(walks.slice(0, 2), true);
    const arrive = holdNextPage();
    await act(async () => nearTheEnd());
    await pressOn("Walk 1", "Join");
    await arrive(pageOf(walks.slice(2)));
    expect(screen.getAllByRole("article")).toHaveLength(3);
    expect(card("Walk 1").getByText("Joined")).toBeVisible();
  });
});

describe("WEB-UI-11 moving between cards", () => {
  it("WEB-UI-11 Next and Previous move one card and take the focus to it", async () => {
    open(manyWalks(3));
    expect(
      card("Walk 1").getByRole("button", { name: "Previous" }),
    ).toBeDisabled();
    await pressOn("Walk 1", "Next");
    expect(shown).toBe(1);
    expect(screen.getByRole("article", { name: "Walk 2" })).toHaveFocus();
    await pressOn("Walk 2", "Previous");
    expect(shown).toBe(0);
    expect(screen.getByRole("article", { name: "Walk 1" })).toHaveFocus();
  });

  it("WEB-UI-11 Page Down and Page Up move one card from the one on screen", async () => {
    open(manyWalks(4));
    await pressKey("PageDown");
    expect(screen.getByRole("article", { name: "Walk 2" })).toHaveFocus();
    // Scrolled on by hand, so the card with the focus is no longer the one on screen.
    shown = 2;
    await pressKey("PageDown");
    expect(screen.getByRole("article", { name: "Walk 4" })).toHaveFocus();
    await pressKey("PageUp");
    expect(screen.getByRole("article", { name: "Walk 3" })).toHaveFocus();
  });

  it("WEB-UI-11 leaves Page Down to a dialog that's open, and to the browser's own shortcuts", async () => {
    open(manyWalks(2));
    await pressKey("PageDown", { ctrlKey: true });
    const dialog = document.body.appendChild(document.createElement("dialog"));
    dialog.open = true;
    await pressKey("PageDown");
    dialog.remove();
    expect(scrolledTo).not.toHaveBeenCalled();
  });

  it("WEB-UI-11 an end card follows the last, with another area or creating one", async () => {
    open(manyWalks(1));
    await pressOn("Walk 1", "Next");
    const end = screen.getByRole("group", {
      name: "That's everything near Lisbon",
    });
    expect(end).toHaveFocus();
    // It isn't one of the activities.
    expect(screen.getByRole("feed")).not.toContainElement(end);
    expect(
      within(end).getByRole("button", { name: "Change area" }),
    ).toBeVisible();
    expect(
      within(end).getByRole("link", { name: "Create one" }),
    ).toHaveAttribute("href", "/create");
    await act(async () =>
      fireEvent.click(within(end).getByRole("button", { name: "Previous" })),
    );
    expect(screen.getByRole("article", { name: "Walk 1" })).toHaveFocus();
  });
});

describe("WEB-UI-11 coming back to the feed", () => {
  const PORTO = { name: "Porto", centre: { lat: 41.1579, lng: -8.6291 } };
  const walks = manyWalks(3);

  it("WEB-UI-11 is at the card that was on screen, without scrolling there", () => {
    const { unmount } = open(walks);
    shown = 2;
    unmount();
    open(walks);
    expect(scrolledTo).toHaveBeenCalledExactlyOnceWith(2, {
      behavior: "instant",
    });
  });

  it("WEB-UI-11 another search starts from its first card", () => {
    const { unmount } = open(walks);
    shown = 2;
    unmount();
    open(walks, false, PORTO);
    expect(scrolledTo).not.toHaveBeenCalled();
  });

  it("WEB-UI-11 so does the next person to sign in on the same page", () => {
    const { unmount } = open(walks);
    shown = 2;
    unmount();
    open(walks, false, LISBON, "bea");
    expect(scrolledTo).not.toHaveBeenCalled();
  });
});

describe("WEB-UI-11 loading more", () => {
  const walks = manyWalks(4);

  it("WEB-UI-11 loads before the end, is busy while it does, and moves nothing", async () => {
    open(walks.slice(0, 2), true);
    const arrive = holdNextPage();
    expect(screen.getByRole("feed")).toHaveAttribute("aria-busy", "false");
    await act(async () => nearTheEnd());
    expect(findActivities).toHaveBeenCalledExactlyOnceWith({
      centre: LISBON.centre,
      filters: "",
      after: { starts_at: walks[1].starts_at, id: walks[1].id },
    });
    expect(screen.getByRole("feed")).toHaveAttribute("aria-busy", "true");
    // Already loading, so it doesn't ask again.
    await act(async () => nearTheEnd());
    expect(findActivities).toHaveBeenCalledOnce();

    await arrive(pageOf(walks.slice(2)));
    expect(screen.getByRole("feed")).toHaveAttribute("aria-busy", "false");
    expect(screen.getAllByRole("article")).toHaveLength(4);
    expect(screen.getAllByRole("article")[0]).toHaveAttribute(
      "aria-setsize",
      "4",
    );
    expect(document.body).toHaveFocus();
    expect(scrolledTo).not.toHaveBeenCalled();
  });

  it("WEB-UI-11 someone already waiting at the end is taken to the first new card", async () => {
    open(walks.slice(0, 2), true);
    const arrive = holdNextPage();
    await act(async () => nearTheEnd());
    await pressOn("Walk 2", "Next");
    await arrive(pageOf(walks.slice(2)));
    expect(screen.getByRole("article", { name: "Walk 3" })).toHaveFocus();
  });

  it("WEB-UI-11 says when more can't be loaded, and tries again only when asked", async () => {
    open(walks.slice(0, 2), true);
    vi.mocked(findActivities).mockRejectedValue(new TypeError("offline"));
    await act(async () => nearTheEnd());
    expect(screen.getByRole("alert")).toHaveTextContent(
      ERROR_MESSAGES.UNAVAILABLE,
    );
    expect(screen.getAllByRole("article")).toHaveLength(2);
    await act(async () => nearTheEnd());
    expect(findActivities).toHaveBeenCalledOnce();

    vi.mocked(findActivities).mockResolvedValue({
      ok: true,
      data: pageOf(walks.slice(2)),
    });
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Try again" })),
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getAllByRole("article")).toHaveLength(4);
    // The button has gone, so the focus goes to what it brought.
    expect(screen.getByRole("article", { name: "Walk 3" })).toHaveFocus();
  });
});
