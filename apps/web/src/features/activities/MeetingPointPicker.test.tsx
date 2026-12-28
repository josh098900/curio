// S25 (WEB-UI-04): search only moves the map; the pin goes where someone taps, drags it or puts the
// middle of the map; and only the pin's own coordinates leave the picker. Mapbox's map is a stand-in.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dropPin,
  loadMap,
  moveMap,
  standInForTheBrowser,
  tapMap,
  theMap,
  thePin,
  zoomMap,
} from "../../../test/fake-map";
import { agree } from "@/shared/map/agreement";
import { searchPlaces, type Place } from "@/shared/places/places";
import type { MeetingPoint } from "./activityDraft";
import MeetingPointPicker from "./MeetingPointPicker";

vi.mock("@vis.gl/react-mapbox", async () =>
  (await import("../../../test/fake-map")).fakeMapbox(),
);
vi.mock("@/shared/places/places", () => ({ searchPlaces: vi.fn() }));

const lisbon = { lat: 38.7056, lng: -9.1447 };
const kiosk: MeetingPoint = {
  point: lisbon,
  timeZone: "Europe/Lisbon",
  note: "By the kiosk",
};
const ribeira: Place = {
  id: "place-1",
  name: "Ribeira das Naus",
  area: "Lisbon, Portugal",
  centre: { lat: 38.7061, lng: -9.1423 },
};

const onUse = vi.fn();
const onClose = vi.fn();

beforeEach(() => {
  standInForTheBrowser();
  agree();
  // jsdom has no dialogs that open.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
  vi.mocked(searchPlaces).mockResolvedValue([ribeira]);
});
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const open = (current: MeetingPoint | null = null) =>
  render(
    <MeetingPointPicker current={current} onUse={onUse} onClose={onClose} />,
  );
async function openWithMap(current?: MeetingPoint) {
  open(current);
  await loadMap();
}

const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => act(async () => fireEvent.click(button(name)));
async function search(words: string) {
  fireEvent.change(screen.getByLabelText("Search for a place"), {
    target: { value: words },
  });
  await press("Search");
}
/** The meeting point given to the form. */
async function used(): Promise<MeetingPoint> {
  await press("Use this meeting point");
  return onUse.mock.calls.at(-1)![0];
}

describe("WEB-UI-04 placing the pin", () => {
  it("WEB-UI-04 by keyboard, Place pin at centre puts it in the middle of the map", async () => {
    await openWithMap();
    expect(button("Use this meeting point")).toBeDisabled();
    await moveMap(lisbon.lng, lisbon.lat);
    act(() => button("Place pin at centre").focus());
    await press("Place pin at centre");
    expect(thePin()).toMatchObject({
      longitude: lisbon.lng,
      latitude: lisbon.lat,
    });
    // The arrows may still have been moving it.
    expect(theMap.stop).toHaveBeenCalled();
    expect(screen.getByText("Pin placed")).toHaveAttribute("role", "status");
    expect(button("Move")).toHaveFocus();
    expect(await used()).toEqual({
      point: lisbon,
      timeZone: "Europe/Lisbon",
      note: "",
    });
  });

  it("WEB-UI-04 by tap, it goes where the map was tapped", async () => {
    await openWithMap();
    await tapMap(-9.15, 38.71);
    expect((await used()).point).toEqual({ lat: 38.71, lng: -9.15 });
  });

  it("WEB-UI-04 by drag, it goes where it was dropped", async () => {
    await openWithMap(kiosk);
    await dropPin(2.17, 41.38);
    expect(await used()).toMatchObject({
      point: { lat: 41.38, lng: 2.17 },
      timeZone: "Europe/Madrid",
    });
  });

  it("WEB-UI-04 Move lifts it, ready to be placed again", async () => {
    await openWithMap(kiosk);
    await press("Move");
    expect(button("Use this meeting point")).toBeDisabled();
    await zoomMap();
    await press("Place pin at centre");
    expect((await used()).point).toEqual(lisbon);
  });

  it("WEB-UI-04 a map scrolled round the world still gives a real longitude", async () => {
    await openWithMap();
    await tapMap(350.85, 38.71);
    expect((await used()).point.lng).toBeCloseTo(-9.15);
  });

  it("WEB-UI-04 there's nowhere to put it until the map has loaded and the host has moved it", async () => {
    open();
    expect(button("Place pin at centre")).toBeDisabled();
    expect(button("Search")).toBeDisabled();
    await loadMap();
    expect(button("Place pin at centre")).toBeDisabled();
    await moveMap(lisbon.lng, lisbon.lat);
    expect(button("Place pin at centre")).toBeEnabled();
  });
});

describe("WEB-UI-04 search", () => {
  it("WEB-UI-04 moves the map and nothing else: the pin's own coordinates are what's used", async () => {
    await openWithMap();
    await moveMap(lisbon.lng, lisbon.lat);
    await search("Ribeira das Naus");
    expect(searchPlaces).toHaveBeenCalledWith("Ribeira das Naus", lisbon);
    expect(screen.getByText("1 place found.")).toHaveAttribute(
      "role",
      "status",
    );
    await press("Ribeira das Naus Lisbon, Portugal");
    expect(theMap.getCenter()).toMatchObject(ribeira.centre);
    expect(theMap.getCanvas()).toHaveFocus();
    // The place found is Mapbox's, so the host moves the map to their own spot before the pin goes in.
    expect(thePin()).toBeNull();
    expect(button("Place pin at centre")).toBeDisabled();
    await zoomMap();
    expect(button("Place pin at centre")).toBeDisabled();
    await moveMap(-9.1425, 38.7063);
    await press("Place pin at centre");
    expect((await used()).point).toEqual({ lat: 38.7063, lng: -9.1425 });
  });

  it("WEB-UI-04 says when nothing matched, and when it couldn't search", async () => {
    await openWithMap();
    vi.mocked(searchPlaces).mockResolvedValueOnce([]);
    await search("Nowhere at all");
    expect(screen.getByText("No places found.")).toHaveAttribute(
      "role",
      "status",
    );
    vi.mocked(searchPlaces).mockRejectedValueOnce(new Error("offline"));
    await search("Lisbon");
    expect(
      screen.getByText(
        "Search isn't working. You can still move the map yourself.",
      ),
    ).toBeVisible();
  });
});

describe("WEB-UI-04 Use my location", () => {
  it("WEB-UI-04 says who sees it first, then moves the map there for the host to place the pin", async () => {
    const getCurrentPosition = vi.fn<Geolocation["getCurrentPosition"]>(
      (found) =>
        found({
          coords: { latitude: 38.712345, longitude: -9.139876 },
        } as GeolocationPosition),
    );
    vi.stubGlobal("navigator", {
      geolocation: { getCurrentPosition },
      permissions: { query: async () => ({ state: "prompt" }) },
    });
    open();
    expect(button("Use my location")).toBeDisabled();
    await loadMap();
    await press("Use my location");
    // The pin can go where they're standing, and people who join see the pin.
    expect(
      screen.getByText(/Mapbox, which draws the map, sees roughly where/),
    ).toHaveTextContent(
      /Only the pin you place is saved, and people who join see it\./,
    );
    expect(getCurrentPosition).not.toHaveBeenCalled();
    await press("Continue");
    expect(theMap.getCenter()).toMatchObject({ lat: 38.712, lng: -9.14 });
    expect(thePin()).toBeNull();
    await press("Place pin at centre");
    expect((await used()).point).toEqual({ lat: 38.712, lng: -9.14 });
  });
});

describe("WEB-UI-04 the note and the way out", () => {
  const note = () => screen.getByLabelText(/^Note for people going/);
  const write = (value: string) =>
    fireEvent.change(note(), { target: { value } });

  it("WEB-UI-04 starts from the meeting point already chosen, and keeps its note", async () => {
    await openWithMap(kiosk);
    expect(thePin()).toMatchObject({ latitude: lisbon.lat });
    expect(note()).toHaveValue("By the kiosk");
    write("Look for the orange vest");
    expect((await used()).note).toBe("Look for the orange vest");
  });

  it("WEB-UI-04 a note's length is counted in characters, and one too long is marked", async () => {
    // One character, but two of the units JavaScript counts a string in.
    const letter = String.fromCodePoint(0x1d49c);
    await openWithMap(kiosk);
    write(letter.repeat(200));
    expect(note()).toBeValid();
    expect(note()).toHaveAccessibleDescription(/200 of 200 characters/);
    write(letter.repeat(201));
    expect(note()).toBeInvalid();
    expect(note()).toHaveAccessibleDescription(/This is too long/);
    expect(button("Use this meeting point")).toBeDisabled();
  });

  it("WEB-UI-04 closing changes nothing", async () => {
    await openWithMap();
    await tapMap(-9.15, 38.71);
    await press("Close");
    expect(onClose).toHaveBeenCalled();
    expect(onUse).not.toHaveBeenCalled();
  });
});
