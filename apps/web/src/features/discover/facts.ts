import type { NearbyActivity } from "@curio/contracts";
import { STATUS_NAMES, statusAt } from "@/shared/status";
import { startsIn } from "@/shared/times";
import { ageRange } from "@/shared/ui/Badges";

/** How long before an activity its card counts down to it. */
const SOON_MS = 3 * 60 * 60 * 1000;

/** What its card, its row and its page all have of an activity. */
export type ShownActivity = Omit<NearbyActivity, "distance_m">;

/** Such as "1 activity", or "20 or more activities" while there are more to load. */
export function countText(count: number, more: boolean) {
  const noun = count === 1 && !more ? "activity" : "activities";
  return `${count}${more ? " or more" : ""} ${noun}`;
}

/** What the feed's card, the list's row and the activity's page all say about it, in words (FR-ACT-04). */
export function factsOf(
  activity: ShownActivity,
  viewerId: string,
  now: number,
) {
  const { starts_at, spaces_left, age_bands, hostel_name } = activity;
  const status = statusAt(activity, now);
  const upcoming = status === "scheduled" || status === "full";
  const soon = Date.parse(starts_at) - now <= SOON_MS;
  const hosting = activity.host_id === viewerId;
  return {
    spaces:
      status === "scheduled" &&
      `${spaces_left} ${spaces_left === 1 ? "space" : "spaces"} left`,
    ages: Object.keys(age_bands).sort().map(ageRange),
    host: hostel_name ?? (hosting ? "you" : activity.host_name),
    countdown: upcoming && soon && startsIn(starts_at, now),
    states: [
      STATUS_NAMES[status],
      hosting && "Hosting",
      activity.has_joined && "Joined",
    ].filter((state) => typeof state === "string"),
  };
}

/** What joining or leaving an activity changes about it. */
export type AttendanceChange = Partial<
  Pick<ShownActivity, "status" | "joined_count" | "spaces_left" | "has_joined">
>;
