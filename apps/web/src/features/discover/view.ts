import type { NearbyActivity } from "@curio/contracts";
import { useSearchParams } from "next/navigation";
import { nameIn, writeFilters, type Filters } from "@/shared/filters";
import { useMediaQuery } from "@/shared/media-query";
import type { Standing } from "@/shared/ui/VerifyFirst";
import type { AttendanceChange } from "./facts";

/** The ways Discover shows what a search found, by their names in the address. */
export const VIEWS = { feed: "Feed", map: "Map", list: "List" };
export type View = keyof typeof VIEWS;

/** What every view is given: the same activities, and ways to load more and to say one has changed. */
export type ViewProps = {
  activities: NearbyActivity[];
  more: boolean;
  loading: boolean;
  failure: string | null;
  /** Once the next page is here, `isWaiting` says whether to give its first activity the focus. */
  loadMore: (isWaiting: () => boolean) => void;
  viewerId: string;
  standing: Standing;
  now: number;
  onChange: (id: string, change: AttendanceChange) => void;
};

/**
 * The view in the address, or the one that suits the screen: the feed on phones, the list on
 * desktop. Null when neither is known, as on the server, which can't see the screen.
 */
export function useView(): View | null {
  const inAddress = nameIn(VIEWS, useSearchParams().get("view"));
  const wide = useMediaQuery("(min-width: 900px)");
  if (inAddress) return inAddress;
  if (wide === null) return null;
  return wide ? "list" : "feed";
}

/** Next follows the address without asking the server for the page again. */
const goTo = (query: URLSearchParams) =>
  window.history.pushState(null, "", query.size > 0 ? `?${query}` : "/");

/** Changes the view, and leaves the filters as they are. */
export function showView(view: View) {
  const query = new URLSearchParams(window.location.search);
  query.set("view", view);
  goTo(query);
}

/** Changes the filters, and leaves the view as it is. */
export function showWith(filters: Filters) {
  const query = new URLSearchParams(writeFilters(filters));
  const view = new URLSearchParams(window.location.search).get("view");
  if (view) query.set("view", view);
  goTo(query);
}
