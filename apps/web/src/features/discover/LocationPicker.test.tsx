// S15 (WEB-UI-22): the explanation comes before the browser's own question, a refusal leaves the
// search, and nothing is kept. The browser's location and Mapbox's search are stand-ins.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { searchPlaces } from "@/shared/places/places";
import { LocationPicker } from "./LocationPicker";

vi.mock("@/shared/places/places", () => ({ searchPlaces: vi.fn() }));

const onChoose = vi.fn();
const onClose = vi.fn();
const getCurrentPosition = vi.fn<Geolocation["getCurrentPosition"]>();

/** What the browser has been told about Curio and location: to ask, or the person's answer. */
const permission = (state: PermissionState) =>
  vi.stubGlobal("navigator", {
    geolocation: { getCurrentPosition },
    permissions: { query: vi.fn(async () => ({ state })) },
  });
const foundAt = (latitude: number, longitude: number) =>
  getCurrentPosition.mockImplementation((found) =>
    found({ coords: { latitude, longitude } } as GeolocationPosition),
  );
const failsWith = (code: number) =>
  getCurrentPosition.mockImplementation((_, failed) =>
    failed!({ code, PERMISSION_DENIED: 1 } as GeolocationPositionError),
  );

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const open = () =>
  render(<LocationPicker onChoose={onChoose} onClose={onClose} />);
const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => act(async () => fireEvent.click(button(name)));
async function search(words: string) {
  fireEvent.change(screen.getByLabelText("Search for a city or area"), {
    target: { value: words },
  });
  await press("Search");
}

describe("WEB-UI-22 Use my location", () => {
  it("WEB-UI-22 explains first, and the browser asks only after Continue", async () => {
    permission("prompt");
    foundAt(38.712345, -9.139876);
    open();
    await press("Use my location");
    expect(button("Use my location")).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByText(/Other people never see your location/),
    ).toHaveTextContent(/On the map, Mapbox sees roughly where you are\.$/);
    expect(getCurrentPosition).not.toHaveBeenCalled();

    await press("Continue");
    // To about 100 metres: nobody needs to know more to say what's near.
    expect(onChoose).toHaveBeenCalledExactlyOnceWith({
      name: null,
      centre: { lat: 38.712, lng: -9.14 },
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("WEB-UI-22 Not now goes back without asking, and the focus with it", async () => {
    permission("prompt");
    open();
    await press("Use my location");
    await press("Not now");
    expect(screen.queryByText(/Other people never see/)).toBeNull();
    expect(button("Use my location")).toHaveFocus();
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it("WEB-UI-22 once allowed, needs no explaining", async () => {
    permission("granted");
    foundAt(38.7223, -9.1393);
    open();
    await press("Use my location");
    expect(onChoose).toHaveBeenCalledOnce();
  });

  it.each([
    ["refused", 1, /^Location is blocked for Curio\./],
    ["not found", 2, /^Your location couldn't be found\./],
    ["too slow", 3, /^Your location couldn't be found\./],
  ])(
    "WEB-UI-22 %s, says so and leaves the search",
    async (_, code, message) => {
      permission("denied");
      failsWith(code);
      open();
      await press("Use my location");
      expect(screen.getByRole("alert")).toHaveTextContent(message);
      expect(onChoose).not.toHaveBeenCalled();
      expect(button("Search")).toBeEnabled();
    },
  );

  it("WEB-UI-22 refused when the browser asks, says so and leaves the search", async () => {
    permission("prompt");
    failsWith(1);
    open();
    await press("Use my location");
    await press("Continue");
    expect(screen.getByRole("alert")).toHaveTextContent(
      /^Location is blocked for Curio\./,
    );
    expect(button("Search")).toBeEnabled();
  });

  it("WEB-UI-22 found only after the picker was closed, changes nothing", async () => {
    permission("granted");
    const { unmount } = open();
    onClose.mockImplementation(unmount);
    await press("Use my location");
    expect(screen.getByText("Finding where you are…")).toBeVisible();
    const [found] = getCurrentPosition.mock.calls[0];
    fireEvent.click(button("Close"));
    act(() =>
      found({
        coords: { latitude: 1, longitude: 1 },
      } as GeolocationPosition),
    );
    expect(onChoose).not.toHaveBeenCalled();
  });
});

describe("WEB-UI-22 searching for a place", () => {
  it("WEB-UI-22 gives the place chosen, telling Mapbox nothing but the words, and keeps nothing in the browser", async () => {
    vi.mocked(searchPlaces).mockResolvedValue([
      {
        id: "porto",
        name: "Porto",
        area: "Portugal",
        centre: { lat: 41.1579, lng: -8.6291 },
      },
    ]);
    open();
    expect(screen.getByText(/^Mapbox finds the places/)).toBeVisible();
    await search("Porto");
    expect(searchPlaces).toHaveBeenCalledExactlyOnceWith("Porto", undefined);
    await press("Porto Portugal");
    expect(onChoose).toHaveBeenCalledExactlyOnceWith({
      name: "Porto",
      centre: { lat: 41.1579, lng: -8.6291 },
    });
    expect(onClose).toHaveBeenCalledOnce();
    expect(localStorage).toHaveLength(0);
    expect(sessionStorage).toHaveLength(0);
  });

  it("WEB-UI-22 says when the search isn't working", async () => {
    vi.mocked(searchPlaces).mockRejectedValue(new TypeError("offline"));
    open();
    await search("Porto");
    expect(screen.getByText(/^Search isn't working\./)).toBeVisible();
  });
});
