import type { NearbyActivity } from "@curio/contracts";
import { startsIn } from "@/shared/times";
import { ageRange } from "@/shared/ui/Badges";

/** How long before an activity its card counts down to it. */
const SOON_MS = 3 * 60 * 60 * 1000;

/** Such as "1 activity", or "20 or more activities" while there are more to load. */
export function countText(count: number, more: boolean) {
  const noun = count === 1 && !more ? "activity" : "activities";
  return `${count}${more ? " or more" : ""} ${noun}`;
}

/** What the feed's card and the list's row both say about an activity, in words (FR-ACT-04). */
export function factsOf(
  activity: NearbyActivity,
  viewerId: string,
  now: number,
) {
  const { starts_at, spaces_left, age_bands, hostel_name } = activity;
  const hosting = activity.host_id === viewerId;
  const soon = Date.parse(starts_at) - now <= SOON_MS;
  return {
    full: activity.status === "full",
    spaces: `${spaces_left} ${spaces_left === 1 ? "space" : "spaces"} left`,
    ages: Object.keys(age_bands).sort().map(ageRange),
    host: hostel_name ?? (hosting ? "you" : activity.host_name),
    states: [
      soon && startsIn(starts_at, now),
      hosting && "Hosting",
      activity.has_joined && "Joined",
    ].filter((state) => state !== false),
  };
}
