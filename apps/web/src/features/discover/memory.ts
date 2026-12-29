import { writeFilters, type Filters } from "@/shared/filters";
import type { SearchPlace } from "@/shared/nearby";

// What Discover keeps while someone visits another page and comes back. It's all in this page's
// memory, which a reload empties.

/** The last place someone chose, only for whoever chose it. */
let chosen: { by: string; place: SearchPlace } | null = null;

export const placeChosenBy = (viewerId: string) =>
  chosen?.by === viewerId ? chosen.place : null;

export function rememberPlace(viewerId: string, place: SearchPlace) {
  chosen = { by: viewerId, place };
}

/** When someone last joined or left anything. */
let changedAt = 0;

export function rememberChange() {
  changedAt = Date.now();
}

/** Whether an answer from then still holds: the browser's Back can bring back an older page. */
export const isUpToDate = (searchedAt: number) => searchedAt >= changedAt;

/** The feed's card on screen as someone left it, and whose search found it. */
let left: { search: string; id: string | undefined } | null = null;

const nameSearch = (
  viewerId: string,
  { centre }: SearchPlace,
  filters: Filters,
) => JSON.stringify([viewerId, centre.lat, centre.lng, writeFilters(filters)]);

export function rememberCard(
  viewerId: string,
  place: SearchPlace,
  filters: Filters,
  id: string | undefined,
) {
  left = { search: nameSearch(viewerId, place, filters), id };
}

export const cardLeftBy = (
  viewerId: string,
  place: SearchPlace,
  filters: Filters,
) =>
  left?.search === nameSearch(viewerId, place, filters) ? left.id : undefined;
