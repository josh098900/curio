import type { ActivityInput, Point } from "@curio/contracts";
import type { Category } from "@/shared/categories";
import { isSkipped } from "./timeZones";

/** Where people meet, as the host's own pin gives it. */
export type MeetingPoint = {
  point: Point;
  /** The time zone at the pin. */
  timeZone: string;
  /** For the people who join. */
  note: string;
};

/** What someone has filled in so far, as the form's controls hold it. */
export type ActivityDraft = {
  title: string;
  description: string;
  category: Category | "";
  /** Local to the activity's time zone, as a datetime-local input gives them. */
  start: string;
  end: string;
  area: string;
  spaces: string;
  meetingPoint: MeetingPoint | null;
  /** Whether the times are in the device's zone, as the host chose, not the meeting point's. */
  inDeviceTime: boolean;
};

/** Changes some parts of the draft. */
export type ChangeDraft = (changes: Partial<ActivityDraft>) => void;

export const EMPTY_DRAFT: ActivityDraft = {
  title: "",
  description: "",
  category: "",
  start: "",
  end: "",
  area: "",
  spaces: "",
  meetingPoint: null,
  inDeviceTime: false,
};

const USUAL_HOURS = 2;

/** A local time some hours after another, or none if that isn't a date. */
function hoursAfter(localTime: string, hours: number): string {
  // Read as UTC, whose clocks never change, so the hours add up.
  const later = new Date(`${localTime}Z`);
  if (Number.isNaN(later.valueOf())) return "";
  later.setUTCHours(later.getUTCHours() + hours);
  return later.toISOString().slice(0, "2027-01-10T19:30".length);
}

/** The usual end for the draft's start, or an hour after it on a night the clocks skip it. */
function usualEnd(draft: ActivityDraft, deviceTimeZone: string | null): string {
  const end = hoursAfter(draft.start, USUAL_HOURS);
  const timeZone = timeZoneOf(draft, deviceTimeZone);
  return timeZone && isSkipped(end, timeZone) ? hoursAfter(end, 1) : end;
}

/**
 * The draft with some parts changed. The end follows the start, and the time zone, until the host
 * sets an end of their own; emptied, it's filled in again with the next start.
 */
export function withChanges(
  draft: ActivityDraft,
  changes: Partial<ActivityDraft>,
  deviceTimeZone: string | null,
): ActivityDraft {
  const changed = { ...draft, ...changes };
  const endFollows =
    draft.end === usualEnd(draft, deviceTimeZone) ||
    (draft.end === "" && "start" in changes);
  if ("end" in changes || !endFollows) return changed;
  return { ...changed, end: usualEnd(changed, deviceTimeZone) };
}

/** The zone the times are in: the meeting point's, or the device's if chosen or until there's one. */
export const timeZoneOf = (
  { meetingPoint, inDeviceTime }: ActivityDraft,
  deviceTimeZone: string | null,
) => (meetingPoint && !inDeviceTime ? meetingPoint.timeZone : deviceTimeZone);

/** The draft as checkActivity takes it, here and on the server. */
export function toActivityInput(
  draft: ActivityDraft,
  { id, deviceTimeZone }: { id: string; deviceTimeZone: string | null },
): ActivityInput {
  const { meetingPoint } = draft;
  return {
    id,
    title: draft.title,
    description: draft.description,
    category: draft.category,
    timezone: timeZoneOf(draft, deviceTimeZone),
    start: draft.start,
    end: draft.end,
    area_label: draft.area,
    max_participants: draft.spaces === "" ? null : Number(draft.spaces),
    meeting_point: meetingPoint?.point,
    meeting_note: meetingPoint?.note,
    hostel_id: null,
  };
}
