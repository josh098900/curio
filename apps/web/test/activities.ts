import type { NearbyActivity } from "@curio/contracts";

/** An activity in Lisbon this evening, seven and a half hours after the time the tests pin. */
export const sunsetWalk: NearbyActivity = {
  id: "a1000000-0000-4000-8000-000000000001",
  title: "Sunset walk to the viewpoint",
  category: "outdoors",
  starts_at: "2027-01-10T19:30:00+00:00",
  ends_at: "2027-01-10T21:00:00+00:00",
  timezone: "Europe/Lisbon",
  area_label: "Alfama",
  approx_lat: 38.715,
  approx_lng: -9.1246,
  distance_m: 812,
  host_id: "c0000000-0000-4000-8000-000000000005",
  host_name: "Hal",
  host_avatar_path: null,
  host_verified: true,
  hostel_id: null,
  hostel_name: null,
  status: "scheduled",
  joined_count: 4,
  spaces_left: 2,
  // As jsonb gives them: the shortest key first.
  age_bands: { "55+": 1, "18-24": 1, "25-34": 2 },
  has_joined: false,
};

/** A number of activities, each a minute after the one before. */
export const manyWalks = (count: number): NearbyActivity[] =>
  Array.from({ length: count }, (_, position) => ({
    ...sunsetWalk,
    id: crypto.randomUUID(),
    title: `Walk ${position + 1}`,
    starts_at: new Date(
      Date.parse(sunsetWalk.starts_at) + position * 60_000,
    ).toISOString(),
  }));
