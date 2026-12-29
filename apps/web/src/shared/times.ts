import { isTimeZone } from "@curio/contracts";

// When an activity is, in words. Always on the clocks where it happens, with the zone named, since
// whoever is looking may be somewhere else.

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

type Times = { starts_at: string; ends_at: string; timezone: string };

/** A time zone as people name it: Buenos Aires for America/Argentina/Buenos_Aires. */
export const cityOf = (timeZone: string) =>
  timeZone.split("/").at(-1)!.replaceAll("_", " ");

/** UTC, for a zone this browser doesn't know: an older one can lack a zone the database takes. */
const knownZone = (timeZone: string) =>
  isTimeZone(timeZone) ? timeZone : "UTC";

/** The parts of an instant as a zone's clocks and calendar show it. */
function partsIn(timeZone: string, instant: string | number) {
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone: knownZone(timeZone),
    hourCycle: "h23",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  return Object.fromEntries(
    format
      .formatToParts(new Date(instant))
      .map(({ type, value }) => [type, value]),
  );
}

/** Such as 7:30 pm. Put together here because browsers and the server space it differently. */
export function clockTime(instant: string, timeZone: string): string {
  const { hour, minute } = partsIn(timeZone, instant);
  const hours = Number(hour);
  return `${hours % 12 || 12}:${minute} ${hours < 12 ? "am" : "pm"}`;
}

/** Such as Sun 10 Jan. */
function dayOf(instant: string, timeZone: string): string {
  const { weekday, day, month } = partsIn(timeZone, instant);
  return `${weekday} ${day} ${month}`;
}

/** Such as "Sun 10 Jan, 7:30 pm to 9:00 pm, Lisbon time", with both dates if it crosses midnight. */
export function whenOf({ starts_at, ends_at, timezone }: Times): string {
  const firstDay = dayOf(starts_at, timezone);
  const lastDay = dayOf(ends_at, timezone);
  const end = clockTime(ends_at, timezone);
  return [
    firstDay,
    `${clockTime(starts_at, timezone)} to ${lastDay === firstDay ? end : `${lastDay}, ${end}`}`,
    `${cityOf(knownZone(timezone))} time`,
  ].join(", ");
}

/** Such as "Starts in 2 hours 1 min", counting part of a minute as a whole one. */
export function startsIn(startsAt: string, now: number): string {
  const minutes = Math.ceil((Date.parse(startsAt) - now) / MINUTE);
  const hours = Math.floor(minutes / 60);
  const parts = [
    hours > 0 && `${hours} ${hours === 1 ? "hour" : "hours"}`,
    minutes % 60 > 0 && `${minutes % 60} min`,
  ];
  return `Starts in ${parts.filter(Boolean).join(" ")}`;
}

/** The date on a zone's calendar, in words, such as 13 October 2026. */
export const longDate = (instant: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: knownZone(timeZone),
    dateStyle: "long",
  }).format(new Date(instant));

/** The date on a zone's calendar, such as 2027-01-10, which is how Swedish writes one. */
export const dateAt = (timeZone: string, instant: number) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: knownZone(timeZone) }).format(
    instant,
  );

/** The time on a zone's clocks, such as 2027-01-10T19:30, which is how a datetime-local input has it. */
export function localTimeAt(timeZone: string, instant: string): string {
  const { hour, minute } = partsIn(timeZone, instant);
  return `${dateAt(timeZone, Date.parse(instant))}T${hour}:${minute}`;
}

/** The date a number of days after another. */
export const daysAfter = (date: string, days: number) =>
  new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);

/** How many days from today a start is, by the calendar where it happens: 0 today, 1 tomorrow. */
export function daysAway(
  startsAt: string,
  timeZone: string,
  now: number,
): number {
  // A date on its own reads as midnight UTC.
  const dayAt = (instant: number) => Date.parse(dateAt(timeZone, instant));
  return (dayAt(Date.parse(startsAt)) - dayAt(now)) / DAY;
}

/** The day of a start as people say it: Today, Tomorrow, or Sat 16 Jan. */
export function dayText(
  startsAt: string,
  timeZone: string,
  now: number,
): string {
  const days = daysAway(startsAt, timeZone, now);
  return ["Today", "Tomorrow"][days] ?? dayOf(startsAt, timeZone);
}
