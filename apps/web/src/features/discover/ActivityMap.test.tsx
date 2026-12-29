// S11 and S12: the map (WEB-UI-05), its pins and what pressing one opens (WEB-UI-23). Mapbox's map is
// a stand-in that draws nothing; the journeys use the real one.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LISBON, manyWalks, sunsetWalk } from "../../../test/activities";
import { stubDialogs, stubScreen } from "../../../test/fake-browser";
import {
  failMap,
  loadMap,
  standInForTheBrowser,
  theMap,
  theMapsProps,
  zoomTo,
} from "../../../test/fake-map";
import { NOW } from "../../../test/fake-supabase";
import { agree } from "@/shared/map/agreement";
import { joinActivity } from "./actions";
import { ActivityMap } from "./ActivityMap";

vi.mock("@vis.gl/react-mapbox", async () =>
  (await import("../../../test/fake-map")).fakeMapbox(),
);
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  ...(await import("../../../test/fake-browser")),
}));
vi.mock("./actions", () => ({ joinActivity: vi.fn() }));
/** Whether the map's own code can be fetched. */
let online: boolean;
vi.mock("./PinMap", async (importOriginal) => {
  const { default: PinMap } = await importOriginal<typeof import("./PinMap")>();
  return {
    get default() {
      if (!online) throw new Error("Failed to load the chunk");
      return PinMap;
    },
  };
});

const loadMore = vi.fn();
const onChange = vi.fn();
const quizNight = {
  ...sunsetWalk,
  id: "quiz",
  title: "Quiz night",
  starts_at: "2027-01-11T20:00:00+00:00",
  ends_at: "2027-01-11T22:00:00+00:00",
};
const dayTrip = {
  ...sunsetWalk,
  id: "trip",
  title: "Day trip to Sintra",
  starts_at: "2027-01-16T10:00:00+00:00",
  ends_at: "2027-01-16T18:00:00+00:00",
  approx_lat: 38.795,
  approx_lng: -9.39,
  distance_m: 23_000,
};

const mapsCodeArrives = () => act(() => vi.dynamicImportSettled());

const open = async (props: Partial<Parameters<typeof ActivityMap>[0]> = {}) => {
  const all = {
    activities: [sunsetWalk, quizNight, dayTrip],
    more: false,
    loading: false,
    failure: null,
    loadMore,
    viewerId: "me",
    standing: "verified" as const,
    now: NOW.getTime(),
    onChange,
    place: LISBON,
    guessed: false,
    ...props,
  };
  const { rerender } = render(<ActivityMap {...all} />);
  await mapsCodeArrives();
  return (changed: typeof props) =>
    rerender(<ActivityMap {...all} {...changed} />);
};
async function openWithMap(props?: Parameters<typeof open>[0]) {
  const rerender = await open(props);
  await loadMap();
  return rerender;
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) =>
  act(async () => fireEvent.click(button(name)));
const cards = () =>
  screen
    .queryAllByRole("article")
    .map((card) => within(card).getByRole("heading").textContent);

beforeEach(() => {
  standInForTheBrowser();
  agree();
  online = true;
});
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("WEB-UI-05 the map", () => {
  it("WEB-UI-05 opens round the place, says its pins are only roughly right, and stops short of the street", async () => {
    await openWithMap();
    const { initialViewState, maxZoom } = theMapsProps();
    const [[west, south], [east, north]] = initialViewState!.bounds as [
      [number, number],
      [number, number],
    ];
    expect((west + east) / 2).toBeCloseTo(LISBON.centre.lng);
    expect((south + north) / 2).toBeCloseTo(LISBON.centre.lat);
    expect(maxZoom).toBe(14);
    expect(
      screen.getByText(/Pins show the area, not the exact place\./),
    ).toBeVisible();
  });

  it("WEB-UI-05 on phones it stands alone; on desktop the list is beside it", async () => {
    await openWithMap();
    expect(cards()).toEqual([]);
    stubScreen({ wide: true });
    await open();
    expect(cards()).toEqual([
      "Sunset walk to the viewpoint",
      "Quiz night",
      "Day trip to Sintra",
    ]);
  });

  it("WEB-UI-05 shows where the person is only when they've said, not on a guess from their connection", async () => {
    const here = { name: null, centre: LISBON.centre };
    const rerender = await openWithMap({ place: here, guessed: true });
    expect(screen.queryByText("You're here")).toBeNull();
    rerender({ place: here, guessed: false });
    expect(screen.getByText("You're here")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Map marker" })).toBeNull();
    rerender({ place: LISBON, guessed: false });
    expect(screen.queryByText("You're here")).toBeNull();
  });

  it("WEB-UI-05 NF-PRIV-03 asks before the first map, with the list for anyone who'd rather not", async () => {
    localStorage.clear();
    await open();
    expect(button("Agree and show the map")).toBeVisible();
    await press("See the list instead");
    expect(location.search).toBe("?view=list");
    expect(localStorage).toHaveLength(0);
  });

  it.each([
    ["Mapbox fails", {}],
    ["the token is missing", { error: new Error("A token is required") }],
    ["its code can't be fetched", null],
  ])(
    "WEB-UI-05 if %s, a short notice and the list, and it can be tried again",
    async (_, mapsError) => {
      online = mapsError !== null;
      await open();
      if (mapsError) await failMap(mapsError);
      expect(screen.getByRole("alert")).toHaveTextContent(
        "The map couldn't load. Everything that's on is in the list.",
      );
      expect(cards()).toHaveLength(3);

      online = true;
      await press("Try again");
      await mapsCodeArrives();
      await loadMap();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(button("2 activities")).toBeVisible();
    },
  );

  it("WEB-UI-05 on phones, more can be loaded from the map", async () => {
    const rerender = await openWithMap({
      activities: manyWalks(2),
      more: true,
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      /^2 or more activities\./,
    );
    await press("Show more");
    expect(loadMore).toHaveBeenCalledOnce();
    // The button goes with the last page, so the focus is somewhere that stays.
    expect(screen.getByRole("status")).toHaveFocus();
    rerender({ activities: manyWalks(3), more: false, failure: "Try later." });
    expect(screen.getByRole("status")).toHaveTextContent(/^3 activities\./);
    expect(screen.getByRole("alert")).toHaveTextContent("Try later.");
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });
});

describe("WEB-UI-23 Show more", () => {
  it("WEB-UI-23 zooms out for a new pin that's out of view, and otherwise leaves the map still", async () => {
    const rerender = await openWithMap({ activities: [sunsetWalk] });
    theMap.getBounds.mockReturnValue({
      contains: ([lng]) => Math.abs(lng - sunsetWalk.approx_lng) < 0.1,
    });
    rerender({ activities: [sunsetWalk, quizNight] });
    expect(theMap.fitBounds).not.toHaveBeenCalled();
    rerender({ activities: [sunsetWalk, quizNight, dayTrip] });
    const [[[west, south], [east, north]]] = theMap.fitBounds.mock.lastCall!;
    expect(west).toBeLessThan(dayTrip.approx_lng);
    expect(south).toBeLessThan(sunsetWalk.approx_lat);
    expect(east).toBeGreaterThan(sunsetWalk.approx_lng);
    expect(north).toBeGreaterThan(dayTrip.approx_lat);
    // One starting, or the map moved by hand, isn't a reason to move it.
    rerender({ activities: [quizNight, dayTrip] });
    expect(theMap.fitBounds).toHaveBeenCalledOnce();
  });

  it("WEB-UI-23 stays still for a new pin in view across the 180° line", async () => {
    const [taveuni, nearby] = [179.99, -179.99].map((approx_lng) => ({
      ...sunsetWalk,
      id: String(approx_lng),
      approx_lng,
    }));
    const rerender = await openWithMap({ activities: [taveuni] });
    // A map that reaches past the line counts on past 180.
    theMap.getBounds.mockReturnValue({
      contains: ([lng]) => lng > 179.8 && lng < 180.2,
    });
    rerender({ activities: [taveuni, nearby] });
    expect(theMap.fitBounds).not.toHaveBeenCalled();
  });
});

describe("WEB-UI-23 pins", () => {
  it("WEB-UI-23 each is a button saying when and what, today by the clock and later by the day", async () => {
    await openWithMap({ activities: [sunsetWalk, dayTrip] });
    expect(button("7:30 pm Sunset walk to the viewpoint")).toBeVisible();
    expect(button("Sat 16 Jan Day trip to Sintra")).toBeVisible();
    // Mapbox would call it an image, which hides the button from a screen reader.
    expect(screen.queryByRole("img", { name: "Map marker" })).toBeNull();
  });

  it("WEB-UI-23 those too close to tell apart are one, until zooming in parts them", async () => {
    const swim = {
      ...dayTrip,
      title: "Swim",
      approx_lat: 38.715,
      approx_lng: -9.1118,
    };
    await openWithMap({ activities: [sunsetWalk, swim] });
    expect(button(/Sunset walk/)).toBeVisible();
    await zoomTo(10);
    expect(button("2 activities")).toBeVisible();
    await zoomTo(14);
    expect(button(/Swim/)).toBeVisible();
  });
});

describe("WEB-UI-23 pressing a pin on a phone", () => {
  const sheet = () => screen.getByRole("region", { name: /here$/ });

  it("WEB-UI-23 opens a sheet with its activity, and Close goes back to the pin", async () => {
    await openWithMap();
    await press(/^Sat 16 Jan/);
    expect(sheet()).toHaveAccessibleName("1 activity here");
    expect(cards()).toEqual(["Day trip to Sintra"]);
    expect(screen.getByRole("article")).toHaveFocus();
    expect(button(/^Sat 16 Jan/)).toHaveAttribute("aria-current", "true");
    // In the middle of what the sheet leaves of the map.
    expect(theMap.easeTo).toHaveBeenCalledExactlyOnceWith({
      center: [dayTrip.approx_lng, dayTrip.approx_lat],
    });
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();

    await press("Close");
    expect(cards()).toEqual([]);
    expect(button(/^Sat 16 Jan/)).toHaveFocus();
  });

  it("WEB-UI-23 goes through everything at a pin and round again, and Escape closes it", async () => {
    await openWithMap();
    await press("2 activities");
    expect(sheet()).toHaveAccessibleName("1 of 2 here");
    await press("Next");
    expect(sheet()).toHaveAccessibleName("2 of 2 here");
    expect(cards()).toEqual(["Quiz night"]);
    await press("Next");
    expect(cards()).toEqual(["Sunset walk to the viewpoint"]);
    await press("Previous");
    expect(cards()).toEqual(["Quiz night"]);
    fireEvent.keyDown(button("Next"), { key: "Escape" });
    expect(cards()).toEqual([]);
    expect(button("2 activities")).toHaveFocus();
  });

  it("WEB-UI-23 an activity that starts leaves the sheet, which goes with its last", async () => {
    const rerender = await openWithMap();
    await press("2 activities");
    await press("Next");
    rerender({ activities: [sunsetWalk, dayTrip] });
    expect(sheet()).toHaveAccessibleName("1 activity here");
    rerender({ activities: [dayTrip] });
    expect(cards()).toEqual([]);
  });
});

describe("WEB-UI-12 joining from the map's sheet", () => {
  it("WEB-UI-12 joins the activity shown, and says what changed about it", async () => {
    vi.mocked(joinActivity).mockResolvedValue({ ok: true, data: undefined });
    await openWithMap();
    await press(/^Sat 16 Jan/);
    await press("Join");
    expect(joinActivity).toHaveBeenCalledExactlyOnceWith({ id: "trip" });
    expect(onChange).toHaveBeenCalledExactlyOnceWith(
      "trip",
      expect.objectContaining({ has_joined: true, joined_count: 5 }),
    );
  });

  it("WEB-UI-12 Escape closes only what's on top of the sheet", async () => {
    stubDialogs();
    await openWithMap({ standing: "unverified" });
    await press(/^Sat 16 Jan/);
    await press("Verify to join");
    const notNow = await screen.findByRole("button", { name: "Not now" });
    fireEvent.keyDown(notNow, { key: "Escape" });
    expect(screen.getByRole("region", { name: /here$/ })).toBeVisible();
  });
});

describe("WEB-UI-23 pressing a pin on desktop", () => {
  it("WEB-UI-23 picks out its rows in the list, and goes to the first", async () => {
    stubScreen({ wide: true });
    await openWithMap();
    await press("2 activities");
    const row = (name: string) => screen.getByRole("article", { name });
    expect(row("Sunset walk to the viewpoint")).toHaveFocus();
    expect(row("Sunset walk to the viewpoint")).toHaveAttribute("data-picked");
    expect(row("Quiz night")).toHaveAttribute("data-picked");
    expect(row("Day trip to Sintra")).not.toHaveAttribute("data-picked");
    expect(screen.queryByRole("region", { name: /here$/ })).toBeNull();
  });
});
