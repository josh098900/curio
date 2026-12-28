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
  const [a, b] = [onScreen(one, zoom), onScreen(other, zoom)];
  return Math.abs(a.x - b.x) < PIN_WIDTH && Math.abs(a.y - b.y) < PIN_HEIGHT;
}

/** Where an activity's public point falls on the flat world, which is a Mercator projection. */
function onScreen({ approx_lat, approx_lng }: NearbyActivity, zoom: number) {
  const world = WORLD_WIDTH * 2 ** zoom;
  const north = Math.log(Math.tan(Math.PI / 4 + inRadians(approx_lat) / 2));
  return {
    x: (approx_lng / 360) * world,
    y: (north / (2 * Math.PI)) * world,
  };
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
