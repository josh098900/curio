// The input rules for an activity (activities, activity_locations), which create_activity and
// update_activity check again in the same order, naming the first field that fails. checkActivity
// lists every problem in that order, so its first is the one the database would name, with the same
// rule id.
//
// Times: the form holds a local date and time in the activity's time zone. One the clocks skip
// doesn't happen and is refused; one that happens twice, as the clocks go back, is the first of the
// two. Each goes to create_activity as the local time with the zone's UTC offset then, which the
// database checks fits the zone, so it refuses a skipped time too and never has to guess which of
// two was meant. A hostel id must be a uuid; whether the caller may post for it, only the database
// can say, after every field.

import { Constants } from "./database.types";
import { FIELD_RULE_MESSAGES, type FieldRule } from "./errors";
import { isPoint, type Point } from "./location";
import { checkRawText, type TextRule } from "./text";

export const TITLE: TextRule = { min: 3, max: 80, refuseHidden: true };
export const DESCRIPTION: TextRule = { min: 0, max: 1000 };
export const AREA_LABEL: TextRule = { min: 2, max: 60 };
export const MEETING_NOTE: TextRule = { min: 0, max: 200 };
export const CANCEL_REASON: TextRule = { min: 0, max: 300 };
/** Places for people joining, not counting the host. */
export const GROUP_SIZE = { min: 1, max: 20 } as const;
export const CATEGORIES = Constants.public.Enums.activity_category;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** A start from 15 minutes to 60 days ahead; the database counts the 60 days as 1,440 hours. */
const EARLIEST_START = 15 * MINUTE;
const LATEST_START = 60 * DAY;
const LONGEST = 12 * HOUR;

/** What an activity's screens say where a rule's or an error code's own message wouldn't help. */
export const ACTIVITY_MESSAGES = {
  no_category: "Choose one",
  no_meeting_point: "Set a meeting point",
  too_soon: "Start at least 15 minutes from now.",
  too_far: "Start within the next 60 days.",
  skipped:
    "The clocks go forward then, so that time doesn't happen. Choose another time.",
  not_after_start: "End after the start.",
  too_long: "End within 12 hours of the start.",
  // More come back one at a time, about every five hours.
  limit_reached:
    "You've reached the limit for new activities. You can create another in a few hours.",
  published: "Your activity is published",
  published_without_changes:
    "Your activity was already published, without your latest changes.",
  joined: "Joined",
  left: "You've left this activity",
  changed: "Your changes are saved",
  // Only the database knows, when it refuses a number of spaces that was enough as the form opened.
  more_have_joined:
    "More people have joined since you opened this. Keep a space for each of them.",
  cancelled: "Your activity is cancelled",
} as const;

const tooFewSpaces = (going: number) =>
  going === 1
    ? "1 person is going, so keep at least 1 space."
    : `${going} people are going, so keep at least ${going} spaces.`;

export type ActivityField =
  | "id"
  | "title"
  | "description"
  | "category"
  | "timezone"
  | "starts_at"
  | "ends_at"
  | "area_label"
  | "max_participants"
  | "meeting_point"
  | "meeting_note"
  | "hostel_id";

export interface ActivityProblem {
  field: ActivityField;
  rule: FieldRule;
  message: string;
}

/** Each refused field's message. */
export const messagesOf = (
  problems: ActivityProblem[],
): Partial<Record<ActivityField, string>> =>
  Object.fromEntries(problems.map(({ field, message }) => [field, message]));

/** What the form holds. `start` and `end` are local, as a datetime-local input gives them. */
export interface ActivityInput {
  id: unknown;
  title: unknown;
  description: unknown;
  category: unknown;
  timezone: unknown;
  start: unknown;
  end: unknown;
  area_label: unknown;
  max_participants: unknown;
  meeting_point: unknown;
  meeting_note: unknown;
  hostel_id: unknown;
}

/** create_activity's arguments. A type, not an interface, so it passes as JSON. */
export type ActivityDetails = {
  title: string;
  description: string | null;
  category: (typeof CATEGORIES)[number];
  timezone: string;
  starts_at: string;
  ends_at: string;
  area_label: string;
  max_participants: number;
};

export type CreateActivityArgs = {
  id: string;
  details: ActivityDetails;
  meeting_point: Point;
  meeting_note: string | null;
  hostel_id: string | null;
};

/** What someone changes about an activity, by create_activity's names. */
type ActivityChanges = Partial<
  ActivityDetails & Pick<CreateActivityArgs, "meeting_point" | "meeting_note">
>;

/** update_activity's arguments. */
export type UpdateActivityArgs = {
  activity_id: string;
  changes: ActivityChanges;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// IANA writes each part of a name with a capital, as the database's list does; Intl ignores case.
const ZONE_NAME = /^[A-Z][A-Za-z0-9_+-]*(\/[A-Z][A-Za-z0-9_+-]*)*$/;
const LOCAL_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

export const isUuid = (id: unknown): id is string =>
  typeof id === "string" && UUID.test(id);

/** An IANA time zone, such as Europe/Lisbon, written as the database knows it. */
export function isTimeZone(zone: unknown): zone is string {
  if (typeof zone !== "string" || !ZONE_NAME.test(zone)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

// The wall-clock time in a zone at an instant, as milliseconds in a UTC calendar.
function wallClock(instant: number, timeZone: string): number {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  });
  const part = Object.fromEntries(
    format.formatToParts(instant).map(({ type, value }) => [type, value]),
  );
  return Date.UTC(
    Number(part.year),
    Number(part.month) - 1,
    Number(part.day),
    Number(part.hour),
    Number(part.minute),
    Number(part.second),
  );
}

function offsetText(offset: number): string {
  const minutes = Math.round(Math.abs(offset) / MINUTE);
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return `${offset < 0 ? "-" : "+"}${hh}:${mm}`;
}

/**
 * A local date and time in a time zone, as an instant and as ISO 8601 with its UTC offset, such as
 * 2027-10-31T01:30:00+01:00. `skipped` when the clocks skip that time; with two, the first.
 */
export function zonedTime(
  local: string,
  timeZone: string,
): { instant: Date; iso: string } | "skipped" | null {
  const match = LOCAL_TIME.exec(local);
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match
    .slice(1)
    .map((field) => Number(field ?? 0));
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  // Date.UTC rolls 30 February over to March, and 12:30:75 to 12:31:15; such a time isn't one.
  const check = new Date(asUtc);
  if (
    [
      check.getUTCFullYear(),
      check.getUTCMonth() + 1,
      check.getUTCDate(),
      check.getUTCHours(),
      check.getUTCMinutes(),
      check.getUTCSeconds(),
    ].join() !== [year, month, day, hour, minute, second].join()
  )
    return null;
  // The offsets a day either side cover any change of the clocks that night. Each gives a
  // candidate instant, which counts only if the zone's clock really reads the local time then.
  const offsets = new Set(
    [asUtc - DAY, asUtc + DAY].map((at) => wallClock(at, timeZone) - at),
  );
  const instants = [...offsets]
    .map((offset) => asUtc - offset)
    .filter((instant) => wallClock(instant, timeZone) === asUtc)
    .sort((a, b) => a - b);
  if (instants.length === 0) return "skipped";
  const [first] = instants;
  const seconds = String(second).padStart(2, "0");
  return {
    instant: new Date(first),
    iso: `${local.slice(0, 16)}:${seconds}${offsetText(asUtc - first)}`,
  };
}

/** The moment a form's start is, or undefined if it doesn't give one. */
function startOf({ start, timezone }: Partial<ActivityInput>) {
  if (typeof start !== "string" || !isTimeZone(timezone)) return undefined;
  const time = zonedTime(start, timezone);
  return time === "skipped" ? undefined : time?.instant.getTime();
}

/**
 * Checks an activity against the time given, as create_activity will. Gives its arguments, or every
 * problem in the order the database checks them. For one that's being changed, `original` is its form
 * as it opened: a start that hasn't moved isn't held to its limits again.
 */
export function checkActivity(
  input: Partial<ActivityInput>,
  now: Date,
  original: Partial<ActivityInput> = {},
): { value: CreateActivityArgs } | { problems: ActivityProblem[] } {
  const problems: ActivityProblem[] = [];
  const refuse = (
    field: ActivityField,
    rule: FieldRule,
    message: string = FIELD_RULE_MESSAGES[rule],
  ) => problems.push({ field, rule, message });
  // A text field's value as stored, or "" once refused.
  const text = (field: ActivityField, raw: unknown, rule: TextRule) => {
    const verdict = checkRawText(raw, rule);
    if ("rule" in verdict) {
      refuse(field, verdict.rule);
      return "";
    }
    return verdict.value;
  };
  const missing = (raw: unknown) =>
    raw === undefined || raw === null || raw === "";

  const id = input.id;
  if (missing(id)) refuse("id", "required");
  else if (!isUuid(id)) refuse("id", "invalid");

  const title = text("title", input.title, TITLE);
  const description = text("description", input.description, DESCRIPTION);

  const category = input.category;
  if (missing(category))
    refuse("category", "required", ACTIVITY_MESSAGES.no_category);
  else if (!(CATEGORIES as readonly unknown[]).includes(category))
    refuse("category", "invalid");

  const zone = input.timezone;
  if (missing(zone)) refuse("timezone", "required");
  else if (!isTimeZone(zone)) refuse("timezone", "invalid");

  // The times mean something only in a valid zone, so they're checked only with one.
  let start: { instant: Date; iso: string } | undefined;
  let end: { instant: Date; iso: string } | undefined;
  if (isTimeZone(zone)) {
    const read = (field: "starts_at" | "ends_at", raw: unknown) => {
      if (missing(raw)) return void refuse(field, "required");
      const time = typeof raw === "string" ? zonedTime(raw, zone) : null;
      if (time === "skipped")
        return void refuse(field, "invalid", ACTIVITY_MESSAGES.skipped);
      if (time === null) return void refuse(field, "invalid");
      return time;
    };
    start = read("starts_at", input.start);
    if (start && start.instant.getTime() !== startOf(original)) {
      const lead = start.instant.getTime() - now.getTime();
      if (lead < EARLIEST_START)
        refuse("starts_at", "invalid", ACTIVITY_MESSAGES.too_soon);
      else if (lead > LATEST_START)
        refuse("starts_at", "invalid", ACTIVITY_MESSAGES.too_far);
    }
    end = read("ends_at", input.end);
    if (start && end) {
      const length = end.instant.getTime() - start.instant.getTime();
      if (length <= 0)
        refuse("ends_at", "invalid", ACTIVITY_MESSAGES.not_after_start);
      else if (length > LONGEST)
        refuse("ends_at", "invalid", ACTIVITY_MESSAGES.too_long);
    }
  }

  const area = text("area_label", input.area_label, AREA_LABEL);

  const size = input.max_participants;
  if (size === undefined || size === null)
    refuse("max_participants", "required");
  else if (
    typeof size !== "number" ||
    !Number.isInteger(size) ||
    size < GROUP_SIZE.min ||
    size > GROUP_SIZE.max
  )
    refuse("max_participants", "invalid");

  const point = input.meeting_point;
  if (point === undefined || point === null)
    refuse("meeting_point", "required", ACTIVITY_MESSAGES.no_meeting_point);
  else if (!isPoint(point)) refuse("meeting_point", "invalid");

  const note = text("meeting_note", input.meeting_note, MEETING_NOTE);

  // create_activity takes it as a uuid; whether the caller may post for it is the database's check.
  const hostel = input.hostel_id;
  if (
    hostel !== undefined &&
    hostel !== null &&
    (typeof hostel !== "string" || !UUID.test(hostel))
  )
    refuse("hostel_id", "invalid");

  if (problems.length > 0 || !start || !end) return { problems };
  const { lat, lng } = point as Point;
  return {
    value: {
      id: id as string,
      details: {
        title,
        description: description || null,
        category: category as ActivityDetails["category"],
        timezone: zone as string,
        starts_at: start.iso,
        ends_at: end.iso,
        area_label: area,
        max_participants: size as number,
      },
      meeting_point: { lat, lng },
      meeting_note: note || null,
      hostel_id: (hostel as string | null | undefined) ?? null,
    },
  };
}

const changeable = ({
  details,
  meeting_point,
  meeting_note,
}: CreateActivityArgs) => ({ ...details, meeting_point, meeting_note });

/**
 * Checks changes to an activity, as update_activity will. `input` is its form now and `original` the
 * form as it opened, when `going` people were going. Gives only what differs, so whatever someone
 * else changed meanwhile stays.
 */
export function checkActivityChanges(
  input: Partial<ActivityInput>,
  original: Partial<ActivityInput>,
  now: Date,
  going = 0,
): { value: UpdateActivityArgs } | { problems: ActivityProblem[] } {
  const after = checkActivity(input, now, original);
  const problems = "problems" in after ? after.problems : [];
  const size = input.max_participants;
  if (typeof size === "number" && size < going)
    problems.push({
      field: "max_participants",
      rule: "invalid",
      message: tooFewSpaces(going),
    });
  if (!("value" in after) || problems.length > 0) return { problems };

  // Refused only where its time zone isn't known, and then every field counts as changed.
  const before = checkActivity(original, now, original);
  const saved: ActivityChanges =
    "value" in before ? changeable(before.value) : {};
  const differs = ([field, value]: [string, unknown]) =>
    JSON.stringify(value) !==
    JSON.stringify(saved[field as keyof ActivityChanges]);
  return {
    value: {
      activity_id: after.value.id,
      changes: Object.fromEntries(
        Object.entries(changeable(after.value)).filter(differs),
      ),
    },
  };
}

/** Why an activity was cancelled, which is optional. */
export const checkCancelReason = (raw: unknown) =>
  checkRawText(raw, CANCEL_REASON);
