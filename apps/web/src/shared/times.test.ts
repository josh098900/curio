// When an activity is, in words: always on the activity's own clocks, whoever is looking.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clockTime,
  dayText,
  daysAway,
  longDate,
  startsIn,
  whenOf,
} from "./times";

const MINUTE = 60 * 1000;
const lisbon = "Europe/Lisbon";

afterEach(() => vi.unstubAllEnvs());

/** In July, Lisbon and London are an hour ahead of UTC, and Madrid two. */
const evening = {
  starts_at: "2027-07-15T18:30:00+00:00",
  ends_at: "2027-07-15T20:00:00+00:00",
};

describe("UT-TIME-01 whose clocks an activity's times are on", () => {
  it.each(["Europe/London", "Europe/Madrid", "America/New_York"])(
    "UT-TIME-01 a Lisbon activity viewed from %s shows in Lisbon time, with the zone named",
    (viewer) => {
      vi.stubEnv("TZ", viewer);
      expect(whenOf({ ...evening, timezone: lisbon })).toBe(
        "Thu 15 Jul, 7:30 pm to 9:00 pm, Lisbon time",
      );
      expect(clockTime(evening.starts_at, lisbon)).toBe("7:30 pm");
    },
  );

  it.each([
    ["2027-01-10T00:05:00Z", "12:05 am"],
    ["2027-01-10T12:00:00Z", "12:00 pm"],
    ["2027-01-10T23:59:00Z", "11:59 pm"],
  ])("UT-TIME-01 %s in Lisbon is %s", (instant, time) =>
    expect(clockTime(instant, lisbon)).toBe(time),
  );

  it("UT-TIME-01 a date in words is the one on that zone's calendar", () => {
    const instant = "2026-10-13T23:30:00Z";
    expect(longDate(instant, lisbon)).toBe("14 October 2026");
    expect(longDate(instant, "Europe/Atlantis")).toBe("13 October 2026");
  });

  it("UT-TIME-01 a zone this browser doesn't know shows in UTC, and says so", () => {
    const timezone = "Europe/Atlantis";
    expect(whenOf({ ...evening, timezone })).toBe(
      "Thu 15 Jul, 6:30 pm to 8:00 pm, UTC time",
    );
    const now = Date.parse("2027-07-14T23:30:00Z");
    expect(daysAway(evening.starts_at, timezone, now)).toBe(1);
  });
});

describe("UT-TIME-02 an activity that crosses midnight", () => {
  it("UT-TIME-02 shows both dates, as they are where it happens", () => {
    // It crosses midnight in Madrid, and not in Lisbon.
    const late = {
      starts_at: "2027-07-15T21:00:00Z",
      ends_at: "2027-07-15T22:30:00Z",
    };
    expect(whenOf({ ...late, timezone: "Europe/Madrid" })).toBe(
      "Thu 15 Jul, 11:00 pm to Fri 16 Jul, 12:30 am, Madrid time",
    );
    expect(whenOf({ ...late, timezone: lisbon })).toBe(
      "Thu 15 Jul, 10:00 pm to 11:30 pm, Lisbon time",
    );
  });
});

describe("UT-TIME-03 startsIn()", () => {
  const start = "2027-01-10T19:30:00Z";
  it.each([
    [1, "Starts in 1 min"],
    [59, "Starts in 59 min"],
    [60, "Starts in 1 hour"],
    [61, "Starts in 1 hour 1 min"],
    [120, "Starts in 2 hours"],
    [121, "Starts in 2 hours 1 min"],
  ])("UT-TIME-03 %i minutes before", (minutes, words) =>
    expect(startsIn(start, Date.parse(start) - minutes * MINUTE)).toBe(words),
  );

  it("UT-TIME-03 counts part of a minute as a whole one, so it never says 0", () => {
    expect(startsIn(start, Date.parse(start) - 1)).toBe("Starts in 1 min");
    expect(startsIn(start, Date.parse(start) - 59.5 * MINUTE)).toBe(
      "Starts in 1 hour",
    );
  });
});

describe("WEB-UI-21 daysAway()", () => {
  const now = Date.parse("2027-01-10T23:30:00Z");
  it.each([
    ["tonight, in Lisbon", "2027-01-10T23:45:00Z", lisbon, 0],
    ["after midnight, in Lisbon", "2027-01-11T00:15:00Z", lisbon, 1],
    // It's already Monday 11 January in Madrid.
    ["the same instant, in Madrid", "2027-01-11T00:15:00Z", "Europe/Madrid", 0],
    ["a week on", "2027-01-17T12:00:00Z", lisbon, 7],
    ["into the next month", "2027-02-01T12:00:00Z", lisbon, 22],
  ])("WEB-UI-21 %s", (_, startsAt, timeZone, days) =>
    expect(daysAway(startsAt, timeZone, now)).toBe(days),
  );
});

describe("WEB-UI-11 dayText()", () => {
  const now = Date.parse("2027-01-10T12:00:00Z");
  it.each([
    ["Today", "2027-01-10T23:30:00Z"],
    ["Tomorrow", "2027-01-11T00:30:00Z"],
    ["Sat 16 Jan", "2027-01-16T10:00:00Z"],
  ])("WEB-UI-11 %s", (words, startsAt) =>
    expect(dayText(startsAt, lisbon, now)).toBe(words),
  );
});
