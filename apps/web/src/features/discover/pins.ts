import type { NearbyActivity, Point } from "@curio/contracts";

/** The room a pin takes on the screen, in pixels. */
const PIN_WIDTH = 116;
const PIN_HEIGHT = 48;

/** The width of Mapbox's flat world at zoom 0, in pixels. It doubles with each zoom. */
const WORLD_WIDTH = 512;

const METRES_PER_DEGREE = 111_320;
const inRadians = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * The activities under each pin at a zoom. Pins that would overlap are one, which stands where its
 * soonest activity is. Those in the same area share a point, so no zoom parts them.
 */
export function groupPins(activities: NearbyActivity[], zoom: number) {
  const groups: NearbyActivity[][] = [];
  for (const activity of activities) {
    const group = groups.find(([soonest]) => overlap(soonest, activity, zoom));
    if (group) group.push(activity);
    else groups.push([activity]);
  }
  return groups;
}

function overlap(one: NearbyActivity, other: NearbyActivity, zoom: number) {
  const world = WORLD_WIDTH * 2 ** zoom;
  const [a, b] = [onWorld(one), onWorld(other)];
  const across = Math.abs(a.x - b.x);
  const up = Math.abs(a.y - b.y);
  // The world goes round, so pins either side of the 180° line are close too.
  return (
    Math.min(across, 1 - across) * world < PIN_WIDTH && up * world < PIN_HEIGHT
  );
}

/** Where an activity's public point falls on the flat world, a Mercator projection one wide. */
function onWorld({ approx_lat, approx_lng }: NearbyActivity) {
  const north = Math.log(Math.tan(Math.PI / 4 + inRadians(approx_lat) / 2));
  return { x: approx_lng / 360, y: north / (2 * Math.PI) };
}

/** The box round a place that reaches its farthest activity, as Mapbox takes it: west and south first. */
export function boxRound(
  { lat, lng }: Point,
  activities: NearbyActivity[],
): [[number, number], [number, number]] {
  const farthest = Math.max(0, ...activities.map((a) => a.distance_m));
  const up = farthest / METRES_PER_DEGREE;
  const across = up / Math.cos(inRadians(lat));
  return [
    [lng - across, lat - up],
    [lng + across, lat + up],
  ];
}
