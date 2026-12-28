import type { NearbyActivity } from "@curio/contracts";
import { useSearchParams } from "next/navigation";
import { useMediaQuery } from "@/shared/media-query";

/** The ways Discover shows what a search found, by their names in the address. */
export const VIEWS = { feed: "Feed", map: "Map", list: "List" };
export type View = keyof typeof VIEWS;

/** What every view is given: the same activities, and a way to load more. */
export type ViewProps = {
  activities: NearbyActivity[];
  more: boolean;
  loading: boolean;
  failure: string | null;
  /** Once the next page is here, `isWaiting` says whether to give its first activity the focus. */
  loadMore: (isWaiting: () => boolean) => void;
  viewerId: string;
  now: number;
};

const isView = (name: string | null): name is View =>
  name !== null && Object.hasOwn(VIEWS, name);

/**
 * The view in the address, or the one that suits the screen: the feed on phones, the list on
 * desktop. Null when neither is known, as on the server, which can't see the screen.
 */
export function useView(): View | null {
  const inAddress = useSearchParams().get("view");
  const wide = useMediaQuery("(min-width: 900px)");
  if (isView(inAddress)) return inAddress;
  if (wide === null) return null;
  return wide ? "list" : "feed";
}

/** Next follows the address without asking the server for the page again. */
export const showView = (view: View) =>
  window.history.pushState(null, "", `?view=${view}`);
