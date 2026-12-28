import type { NearbyActivity, Point } from "@curio/contracts";

/** Somewhere to look round. It's never stored, and never put in an address. */
export type SearchPlace = {
  /** Null for where the person is. */
  name: string | null;
  centre: Point;
};

/** A place as a sentence names it, such as "Near Lisbon" or "Near you". */
export const nameOf = (place: SearchPlace) => place.name ?? "you";

export type NearbySearch = {
  centre: Point;
  /** What to look for, as writeFilters() puts it, or "" for everything. */
  filters: string;
  /** The last activity on the page before, or null for the first page. */
  after: { starts_at: string; id: string } | null;
};

export type NearbyPage = {
  /** Soonest first. */
  activities: NearbyActivity[];
  /** Whether another page follows. */
  more: boolean;
};
