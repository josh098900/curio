import type { ActivityInput, Point } from "@curio/contracts";
import type { Category } from "@/shared/categories";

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

/** Changes one part of the draft. */
export type ChangeDraft = <Part extends keyof ActivityDraft>(
  part: Part,
  value: ActivityDraft[Part],
) => void;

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
