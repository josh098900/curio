// When an activity is: on the clocks where it happens, with the zone named, since whoever reads the
// email may be somewhere else. A copy of whenOf in apps/web/src/shared/times.ts; the tests of both
// expect the same words.

export type Times = { startsAt: Date; endsAt: Date; timezone: string };

/** UTC for a zone Deno doesn't know: Postgres has its own list, which can be newer. */
function knownZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone });
    return timeZone;
  } catch {
    return "UTC";
  }
}

/** An instant as a zone's calendar and clocks show it, such as Sun 10 Jan and 7:30 pm. */
function dayAndTime(instant: Date, timeZone: string) {
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hourCycle: "h23",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  const { weekday, day, month, hour, minute } = Object.fromEntries(
    format.formatToParts(instant).map(({ type, value }) => [type, value]),
  );
  const hours = Number(hour);
  return {
    day: `${weekday} ${day} ${month}`,
    time: `${hours % 12 || 12}:${minute} ${hours < 12 ? "am" : "pm"}`,
  };
}

/** Such as "Sun 10 Jan, 7:30 pm to 9:00 pm, Lisbon time", with both dates past midnight. */
export function whenOf({ startsAt, endsAt, timezone }: Times): string {
  const zone = knownZone(timezone);
  const start = dayAndTime(startsAt, zone);
  const end = dayAndTime(endsAt, zone);
  const finish = end.day === start.day ? end.time : `${end.day}, ${end.time}`;
  const city = zone.split("/").at(-1)!.replaceAll("_", " ");
  return `${start.day}, ${start.time} to ${finish}, ${city} time`;
}
