// Mapbox, answered for by Playwright with an empty map, so nothing leaves the machine. The map
// itself is the real one.
import type { Page } from "@playwright/test";

const EMPTY_MAP = {
  version: 8,
  sources: {
    // Mapbox shows its logo and credit for a source that asks for them, as its own do.
    streets: {
      type: "vector",
      tiles: ["https://api.mapbox.com/tiles/{z}/{x}/{y}.pbf"],
      attribution: "© Mapbox © OpenStreetMap",
      mapbox_logo: true,
    },
  },
  layers: [
    { id: "land", type: "background", paint: { "background-color": "#dde" } },
    { id: "road", type: "line", source: "streets", "source-layer": "road" },
  ],
};

type FoundPlace = {
  name: string;
  where: string;
  lat: number;
  lng: number;
};

/** For a search to find. In Madrid, so a time zone taken from anywhere but the pin would show. */
export const PLAZA_MAYOR: FoundPlace = {
  name: "Plaza Mayor",
  where: "Madrid, Spain",
  lat: 40.4155,
  lng: -3.7074,
};

const asSearchResult = ({ name, where, lat, lng }: FoundPlace) => ({
  properties: {
    mapbox_id: name,
    name,
    place_formatted: where,
    coordinates: { latitude: lat, longitude: lng },
  },
});

/** Answers for Mapbox, whose searches all find one place. Gives the addresses it has been asked for. */
export async function standInForMapbox(page: Page, place?: FoundPlace) {
  const asked: string[] = [];
  await page.route(/^https:\/\/(api|events)\.mapbox\.com\//, (route) => {
    const { hostname, pathname } = new URL(route.request().url());
    asked.push(hostname + pathname);
    if (hostname.startsWith("events.") || pathname.startsWith("/tiles/"))
      return route.fulfill({ status: 204 });
    if (pathname.startsWith("/styles/"))
      return route.fulfill({ json: EMPTY_MAP });
    if (pathname.startsWith("/search/"))
      return route.fulfill({
        json: { features: place ? [asSearchResult(place)] : [] },
      });
    return route.fulfill({ json: {} });
  });
  return asked;
}
