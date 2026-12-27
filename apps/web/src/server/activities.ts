import "server-only";
import type { NearbyActivity, Point } from "@curio/contracts";
import {
  SEARCH_RADIUS_KM,
  type NearbyPage,
  type NearbySearch,
} from "@/shared/nearby";
import { oneCallBackend, type Backend } from "./backend";
import { requireUser } from "./session";
import { createSupabase } from "./supabase";

const PAGE_SIZE = 20;

/**
 * A page of the activities near a place (FR-ACT-02). supabase-js posts it, which keeps the place in
 * the body: this function could also be called with GET, which would put it in the gateway's logs.
 */
export async function searchNearby(
  backend: Backend,
  { centre, after }: NearbySearch,
): Promise<NearbyPage> {
  const found = await backend.rpc("nearby_activities", {
    lat: centre.lat,
    lng: centre.lng,
    radius_km: SEARCH_RADIUS_KM,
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
export async function activitiesNear(centre: Point): Promise<NearbyPage> {
  await requireUser("/");
  const backend = oneCallBackend(await createSupabase());
  return searchNearby(backend, { centre, after: null });
}
