import type { SearchPlace } from "@/shared/nearby";

// The last place someone chose, so Discover still shows it when they come back from another page.
// It's kept only in this page's memory, which a reload empties, and only for whoever chose it.
let chosen: { by: string; place: SearchPlace } | null = null;

export const placeChosenBy = (viewerId: string) =>
  chosen?.by === viewerId ? chosen.place : null;

export function rememberPlace(viewerId: string, place: SearchPlace) {
  chosen = { by: viewerId, place };
}
