import "server-only";
import {
  isUuid,
  type ActivityDetails,
  type NearbyActivity,
  type Plan,
  type Point,
} from "@curio/contracts";
import timeZoneAt from "@photostructure/tz-lookup";
import { readFilters, type Filters } from "@/shared/filters";
import type { NearbyPage, NearbySearch } from "@/shared/nearby";
import { dateAt, daysAfter } from "@/shared/times";
import { BackendFailure, oneCallBackend, type Backend } from "./backend";
import { requireUser } from "./session";
import { createSupabase } from "./supabase";

const PAGE_SIZE = 20;

/** How many days from today each choice of days starts and ends. */
const SPANS = { today: [0, 0], tomorrow: [1, 1], week: [0, 6] };

/** The dates to look between. Today is the place's own, since the person can be anywhere. */
function datesOf(
  { when, from, to }: Filters,
  { lat, lng }: Point,
  now: number,
) {
  if (when === null || when === "dates")
    return { date_from: from || null, date_to: to || null };
  const today = dateAt(timeZoneAt(lat, lng), now);
  const [first, last] = SPANS[when].map((days) => daysAfter(today, days));
  return { date_from: first, date_to: last };
}

/**
 * A page of the activities near a place (FR-ACT-02, FR-ACT-03). supabase-js posts it, which keeps
 * the place in the body: this function could also be called with GET, which would put it in the
 * gateway's logs.
 */
export async function searchNearby(
  backend: Backend,
  { centre, filters: written, after }: NearbySearch,
): Promise<NearbyPage> {
  const filters = readFilters(new URLSearchParams(written));
  const found = await backend.rpc("nearby_activities", {
    lat: centre.lat,
    lng: centre.lng,
    radius_km: filters.distanceKm,
    filters: {
      ...datesOf(filters, centre, Date.now()),
      categories: filters.categories.length > 0 ? filters.categories : null,
      host_type: filters.host,
    },
    cursor: after,
    // One more than a page holds says whether another follows.
    page_size: PAGE_SIZE + 1,
  });
  return {
    activities: found.slice(0, PAGE_SIZE) as NearbyActivity[],
    more: found.length > PAGE_SIZE,
  };
}

/** The first page of activities near a place, for Discover as it opens. */
export async function activitiesNear(
  centre: Point,
  filters: string,
): Promise<NearbyPage> {
  await requireUser("/");
  const backend = oneCallBackend(await createSupabase());
  return searchNearby(backend, { centre, filters, after: null });
}

/** Everything an activity's page shows, or null when there's none that the person can see. */
export async function activityDetails(
  id: string,
): Promise<{ activity: ActivityDetails; readAt: number } | null> {
  // The database reports text it can't read as an id as a fault.
  if (!isUuid(id)) return null;
  await requireUser(`/activities/${id}`);
  const backend = oneCallBackend(await createSupabase());
  try {
    const [activity] = await backend.rpc("activity_details", {
      activity_id: id,
    });
    return { activity: activity as ActivityDetails, readAt: Date.now() };
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

const isNotFound = (error: unknown) =>
  error instanceof BackendFailure &&
  "error" in error.outcome &&
  error.outcome.error.code === "NOT_FOUND";

/** What the person hosts or is going to, soonest first (FR-ACT-07). */
export async function myPlans(): Promise<{ plans: Plan[]; readAt: number }> {
  await requireUser("/plans");
  const backend = oneCallBackend(await createSupabase());
  const plans = (await backend.rpc("my_plans", {})) as Plan[];
  return { plans, readAt: Date.now() };
}
