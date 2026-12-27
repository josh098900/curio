import type { Point } from "@curio/contracts";

const SEARCH_ADDRESS = "https://api.mapbox.com/search/geocode/v6/forward";
const MOST_PLACES = 5;

/** Somewhere Mapbox found. Its results mustn't be stored, so none is, even in the browser's cache. */
export type Place = { id: string; name: string; area: string; centre: Point };

/** The parts of Mapbox's answer that are used. */
type Answer = {
  features: {
    properties: {
      mapbox_id: string;
      name: string;
      place_formatted?: string;
      coordinates: { latitude: number; longitude: number };
    };
  }[];
};

/**
 * Streets, areas and towns that match, those near a point first if there is one. Rejects when the
 * search fails. The point can be the exact meeting point, so Mapbox is sent only roughly where it
 * is: to a tenth of a degree, about 11 km.
 */
export async function searchPlaces(
  words: string,
  near?: Point,
): Promise<Place[]> {
  const address = new URL(SEARCH_ADDRESS);
  address.search = new URLSearchParams({
    q: words,
    ...(near && {
      proximity: `${near.lng.toFixed(1)},${near.lat.toFixed(1)}`,
    }),
    limit: String(MOST_PLACES),
    access_token: process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "",
  }).toString();
  const response = await fetch(address, { cache: "no-store" });
  if (!response.ok) throw new Error("The place search failed.");
  const { features } = (await response.json()) as Answer;
  return features.map(({ properties }) => ({
    id: properties.mapbox_id,
    name: properties.name,
    area: properties.place_formatted ?? "",
    centre: {
      lat: properties.coordinates.latitude,
      lng: properties.coordinates.longitude,
    },
  }));
}
