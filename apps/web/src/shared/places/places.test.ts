// The place search's one request to Mapbox, and what it makes of the answer.
import { afterEach, describe, expect, it, vi } from "vitest";
import { searchPlaces } from "./places";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("WEB-UI-04 searchPlaces()", () => {
  it("WEB-UI-04 asks for a few places near the middle of the map, giving only roughly where that is, and has nothing stored", async () => {
    vi.stubEnv("NEXT_PUBLIC_MAPBOX_TOKEN", "pk.test");
    const fetched = vi.fn<typeof fetch>(async () =>
      Response.json({
        features: [
          {
            properties: {
              mapbox_id: "one",
              name: "Ribeira das Naus",
              place_formatted: "Lisbon, Portugal",
              coordinates: { latitude: 38.7061, longitude: -9.1423 },
            },
          },
          {
            properties: {
              mapbox_id: "two",
              name: "Portugal",
              coordinates: { latitude: 39.5, longitude: -8 },
            },
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetched);
    expect(
      await searchPlaces("Ribeira", { lat: 38.70563, lng: -9.14471 }),
    ).toEqual([
      {
        id: "one",
        name: "Ribeira das Naus",
        area: "Lisbon, Portugal",
        centre: { lat: 38.7061, lng: -9.1423 },
      },
      { id: "two", name: "Portugal", area: "", centre: { lat: 39.5, lng: -8 } },
    ]);
    const [address, options] = fetched.mock.calls[0] as [URL, RequestInit];
    // Not even by the browser's own cache.
    expect(options).toEqual({ cache: "no-store" });
    expect(address.origin + address.pathname).toBe(
      "https://api.mapbox.com/search/geocode/v6/forward",
    );
    expect(Object.fromEntries(address.searchParams)).toEqual({
      q: "Ribeira",
      proximity: "-9.1,38.7",
      limit: "5",
      access_token: "pk.test",
    });
  });

  it("WEB-UI-22 with no map to search near, sends only the words", async () => {
    const fetched = vi.fn<typeof fetch>(async () =>
      Response.json({ features: [] }),
    );
    vi.stubGlobal("fetch", fetched);
    expect(await searchPlaces("Porto")).toEqual([]);
    const [address] = fetched.mock.calls[0] as [URL];
    expect(address.searchParams.has("proximity")).toBe(false);
  });

  it("WEB-UI-04 fails when Mapbox refuses", async () => {
    vi.stubGlobal("fetch", async () => new Response("no", { status: 401 }));
    await expect(searchPlaces("x", { lat: 0, lng: 0 })).rejects.toThrow();
  });
});
