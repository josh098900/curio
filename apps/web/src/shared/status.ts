import type { ActivityStatus } from "@curio/contracts";

/** An activity's status in a chip, where there's something to say. */
export const STATUS_NAMES: Partial<Record<ActivityStatus, string>> = {
  full: "Full",
  in_progress: "Happening now",
  completed: "Finished",
  cancelled: "Cancelled",
};

/** An activity's status now, since a page can stay open while it starts and ends. */
export function statusAt(
  activity: { status: ActivityStatus; starts_at: string; ends_at: string },
  now: number,
): ActivityStatus {
  if (activity.status === "cancelled") return "cancelled";
  if (Date.parse(activity.ends_at) <= now) return "completed";
  if (Date.parse(activity.starts_at) <= now) return "in_progress";
  return activity.status;
}

/** Whether it's still to come, full or not. */
export const isUpcoming = (status: ActivityStatus) =>
  status === "scheduled" || status === "full";

/** How many more people can join, in words. */
export const spacesText = (left: number) =>
  `${left} ${left === 1 ? "space" : "spaces"} left`;
