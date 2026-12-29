import type { ActivityDetails } from "@curio/contracts";
import timeZoneAt from "@photostructure/tz-lookup";
import { localTimeAt } from "@/shared/times";
import type { ActivityDraft, MeetingPoint } from "./activityDraft";

/** What an activity says now, as its form holds it. For the server: it brings the map of time zones. */
export function draftOf(activity: ActivityDetails): ActivityDraft {
  const { timezone } = activity;
  const meetingPoint = meetingPointOf(activity);
  return {
    title: activity.title,
    description: activity.description ?? "",
    category: activity.category,
    start: localTimeAt(timezone, activity.starts_at),
    end: localTimeAt(timezone, activity.ends_at),
    area: activity.area_label,
    spaces: String(activity.joined_count + activity.spaces_left),
    meetingPoint,
    chosenZone: timezone === meetingPoint?.timeZone ? null : timezone,
  };
}

function meetingPointOf({
  exact_lat: lat,
  exact_lng: lng,
  meeting_note,
}: ActivityDetails): MeetingPoint | null {
  if (lat === null || lng === null) return null;
  return {
    point: { lat, lng },
    timeZone: timeZoneAt(lat, lng),
    note: meeting_note ?? "",
  };
}
