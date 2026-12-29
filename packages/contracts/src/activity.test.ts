// A new activity's input rules (UT-VAL-05 to UT-VAL-11, UT-VAL-20 to UT-VAL-23), which
// create_activity checks again, and changes to one (UT-VAL-24), which update_activity does.
// Times are local to the activity's own time zone, set explicitly: Europe/Lisbon and
// Europe/London, whose clocks go forward at 01:00 UTC on 28 March 2027 and back at 01:00 UTC on
// 31 October 2027.
import { describe, expect, it } from "vitest";
import {
  ACTIVITY_MESSAGES,
  checkActivity,
  checkActivityChanges,
  isTimeZone,
  messagesOf,
  zonedTime,
  type ActivityInput,
} from "./activity";

// The seed's time: Sunday 10 January 2027, 12:00 UTC, when Lisbon is on UTC.
const NOW = new Date("2027-01-10T12:00:00Z");

const VALID: ActivityInput = {
  id: "e0000000-0000-4000-8000-000000000001",
  title: "Sunset walk to the castle",
  description: "An easy walk to the viewpoints.",
  category: "outdoors",
  timezone: "Europe/Lisbon",
  start: "2027-01-15T18:00",
  end: "2027-01-15T20:00",
  area_label: "Alfama",
  max_participants: 6,
  meeting_point: { lat: 38.7114, lng: -9.13 },
  meeting_note: "By the fountain",
  hostel_id: null,
};

/** The problems with VALID changed, as [field, rule, message], or [] when it's accepted. */
function problems(changes: Partial<ActivityInput>, now = NOW) {
  const verdict = checkActivity({ ...VALID, ...changes }, now);
  return "problems" in verdict
    ? verdict.problems.map(({ field, rule, message }) => [field, rule, message])
    : [];
}

function fields(changes: Partial<ActivityInput>, now = NOW) {
  return problems(changes, now).map(([field, rule]) => `${field} ${rule}`);
}

describe("UT-VAL-20 a valid activity", () => {
  it("UT-VAL-20 becomes create_activity's arguments, its text as stored and its times as instants with their offset", () => {
    expect(
      checkActivity(
        {
          ...VALID,
          title: "  Sunset walk  ",
          description: "  ",
          meeting_note: "",
        },
        NOW,
      ),
    ).toEqual({
      value: {
        id: VALID.id,
        details: {
          title: "Sunset walk",
          description: null,
          category: "outdoors",
          timezone: "Europe/Lisbon",
          starts_at: "2027-01-15T18:00:00+00:00",
          ends_at: "2027-01-15T20:00:00+00:00",
          area_label: "Alfama",
          max_participants: 6,
        },
        meeting_point: { lat: 38.7114, lng: -9.13 },
        meeting_note: null,
        hostel_id: null,
      },
    });
  });

  it("UT-VAL-20 lists every problem in the order create_activity checks, so the first is the one it names", () => {
    expect(
      fields({ title: "ab", max_participants: 0, start: "tomorrow", id: "" }),
    ).toEqual([
      "id required",
      "title too_short",
      "starts_at invalid",
      "max_participants invalid",
    ]);
  });
});

describe("UT-VAL-05 titles", () => {
  it.each([3, 80])(
    "UT-VAL-05 a title of %i characters is accepted",
    (length) => {
      expect(fields({ title: "t".repeat(length) })).toEqual([]);
    },
  );

  it.each([
    [2, "too_short"],
    [81, "too_long"],
  ])("UT-VAL-05 a title of %i characters is refused", (length, rule) => {
    expect(fields({ title: "t".repeat(length) })).toEqual([`title ${rule}`]);
  });
});

describe("UT-VAL-06 group size", () => {
  it.each([1, 20])("UT-VAL-06 %j is accepted", (size) => {
    expect(fields({ max_participants: size })).toEqual([]);
  });

  it.each([0, 21, 1.5, -1, "5", Number.NaN])(
    "UT-VAL-06 %j is refused",
    (size) => {
      expect(fields({ max_participants: size })).toEqual([
        "max_participants invalid",
      ]);
    },
  );
});

describe("UT-VAL-07 how far ahead the start is", () => {
  it("UT-VAL-07 15 minutes from now is accepted, and 14 isn't", () => {
    expect(
      fields({ start: "2027-01-10T12:15", end: "2027-01-10T13:00" }),
    ).toEqual([]);
    expect(
      problems({ start: "2027-01-10T12:14", end: "2027-01-10T13:00" }),
    ).toEqual([["starts_at", "invalid", ACTIVITY_MESSAGES.too_soon]]);
  });

  it("UT-VAL-07 60 days away is accepted, and 61 isn't", () => {
    expect(
      fields({ start: "2027-03-11T12:00", end: "2027-03-11T13:00" }),
    ).toEqual([]);
    expect(
      problems({ start: "2027-03-12T12:00", end: "2027-03-12T13:00" }),
    ).toEqual([["starts_at", "invalid", ACTIVITY_MESSAGES.too_far]]);
  });
});

describe("UT-VAL-08 how long it lasts", () => {
  it("UT-VAL-08 12 hours is accepted", () => {
    expect(fields({ end: "2027-01-16T06:00" })).toEqual([]);
  });

  it("UT-VAL-08 an end equal to the start, or 12 hours and 1 minute after it, is refused", () => {
    expect(problems({ end: "2027-01-15T18:00" })).toEqual([
      ["ends_at", "invalid", ACTIVITY_MESSAGES.not_after_start],
    ]);
    expect(problems({ end: "2027-01-16T06:01" })).toEqual([
      ["ends_at", "invalid", ACTIVITY_MESSAGES.too_long],
    ]);
  });
});

describe("UT-VAL-09 and UT-VAL-10 clock changes", () => {
  const MARCH = new Date("2027-03-20T12:00:00Z");
  const OCTOBER = new Date("2027-10-20T12:00:00Z");

  it.each(["Europe/London", "Europe/Lisbon"])(
    "UT-VAL-09 01:30 on the night the clocks go forward in %s, a time that never happens, is refused with a clear message",
    (timezone) => {
      expect(zonedTime("2027-03-28T01:30", timezone)).toBe("skipped");
      expect(
        problems(
          { timezone, start: "2027-03-28T01:30", end: "2027-03-28T04:00" },
          MARCH,
        ),
      ).toEqual([["starts_at", "invalid", ACTIVITY_MESSAGES.skipped]]);
      expect(ACTIVITY_MESSAGES.skipped).toMatch(/clocks go forward/);
    },
  );

  it.each(["Europe/London", "Europe/Lisbon"])(
    "UT-VAL-10 01:30 on the night the clocks go back in %s, a time that happens twice, is the first 01:30, with its UTC offset",
    (timezone) => {
      const time = zonedTime("2027-10-31T01:30", timezone);
      expect(time).toEqual({
        instant: new Date("2027-10-31T00:30:00Z"),
        iso: "2027-10-31T01:30:00+01:00",
      });
      const verdict = checkActivity(
        {
          ...VALID,
          timezone,
          start: "2027-10-31T01:30",
          end: "2027-10-31T03:00",
        },
        OCTOBER,
      );
      expect("value" in verdict && verdict.value.details).toMatchObject({
        starts_at: "2027-10-31T01:30:00+01:00",
        ends_at: "2027-10-31T03:00:00+00:00",
      });
    },
  );

  it("UT-VAL-22 times either side of the changes carry the offset in force then", () => {
    expect(zonedTime("2027-03-28T00:59", "Europe/London")).toMatchObject({
      iso: "2027-03-28T00:59:00+00:00",
    });
    expect(zonedTime("2027-03-28T02:00", "Europe/London")).toMatchObject({
      iso: "2027-03-28T02:00:00+01:00",
    });
    expect(zonedTime("2027-10-31T02:00", "Europe/Lisbon")).toMatchObject({
      instant: new Date("2027-10-31T02:00:00Z"),
    });
  });

  it("UT-VAL-23 a date or time that doesn't exist on any calendar is refused", () => {
    expect(zonedTime("2027-02-30T18:00", "Europe/Lisbon")).toBeNull();
    expect(zonedTime("2027-01-15T24:30", "Europe/Lisbon")).toBeNull();
    expect(zonedTime("2027-01-15T18:00:75", "Europe/Lisbon")).toBeNull();
    expect(zonedTime("tomorrow", "Europe/Lisbon")).toBeNull();
    expect(fields({ start: "2027-02-30T18:00" })).toEqual([
      "starts_at invalid",
    ]);
  });
});

describe("UT-VAL-11 time zones", () => {
  it("UT-VAL-11 an unknown time zone is refused", () => {
    expect(isTimeZone("Europe/Atlantis")).toBe(false);
    expect(fields({ timezone: "Europe/Atlantis" })).toEqual([
      "timezone invalid",
    ]);
  });

  it("UT-VAL-11 a name the database doesn't know as written is refused too", () => {
    for (const zone of [
      "europe/lisbon",
      "posix/Europe/Lisbon",
      "Factory",
      "",
      42,
    ])
      expect(isTimeZone(zone)).toBe(false);
    expect(fields({ timezone: undefined })).toEqual(["timezone required"]);
  });

  it("UT-VAL-11 IANA names are accepted", () => {
    for (const zone of [
      "Europe/Lisbon",
      "Europe/London",
      "America/Argentina/Buenos_Aires",
      "UTC",
      "Etc/GMT+5",
    ])
      expect(isTimeZone(zone)).toBe(true);
  });
});

describe("UT-VAL-21 the other fields", () => {
  it("UT-VAL-21 refuses what create_activity refuses", () => {
    expect(fields({ id: "not-a-uuid" })).toEqual(["id invalid"]);
    expect(fields({ title: 123 })).toEqual(["title invalid"]);
    expect(fields({ title: "Sun​set walk" })).toEqual([
      "title hidden_characters",
    ]);
    expect(fields({ description: "d".repeat(1001) })).toEqual([
      "description too_long",
    ]);
    expect(fields({ category: "party" })).toEqual(["category invalid"]);
    expect(fields({ category: undefined })).toEqual(["category required"]);
    expect(fields({ category: "" })).toEqual(["category required"]);
    expect(fields({ timezone: "" })).toEqual(["timezone required"]);
    expect(fields({ start: "" })).toEqual(["starts_at required"]);
    expect(fields({ hostel_id: "H1" })).toEqual(["hostel_id invalid"]);
    expect(fields({ start: undefined })).toEqual(["starts_at required"]);
    expect(fields({ area_label: "A" })).toEqual(["area_label too_short"]);
    expect(fields({ area_label: "a".repeat(61) })).toEqual([
      "area_label too_long",
    ]);
    expect(fields({ max_participants: undefined })).toEqual([
      "max_participants required",
    ]);
    expect(fields({ meeting_point: null })).toEqual(["meeting_point required"]);
    expect(fields({ meeting_point: { lat: 90.0000001, lng: 0 } })).toEqual([
      "meeting_point invalid",
    ]);
    expect(fields({ meeting_point: { lat: "38.7", lng: -9.1 } })).toEqual([
      "meeting_point invalid",
    ]);
    expect(fields({ meeting_point: [38.7, -9.1] })).toEqual([
      "meeting_point invalid",
    ]);
    expect(fields({ meeting_note: "n".repeat(201) })).toEqual([
      "meeting_note too_long",
    ]);
    expect(fields({ meeting_note: 123 })).toEqual(["meeting_note invalid"]);
  });

  it("UT-VAL-21 says to choose a category and to set a meeting point, which aren't typed in", () => {
    expect(problems({ category: "", meeting_point: null })).toEqual([
      ["category", "required", ACTIVITY_MESSAGES.no_category],
      ["meeting_point", "required", ACTIVITY_MESSAGES.no_meeting_point],
    ]);
  });

  it("UT-VAL-21 passes a hostel id on for the database to check", () => {
    const hostel = "b0000000-0000-4000-8000-000000000001";
    const verdict = checkActivity({ ...VALID, hostel_id: hostel }, NOW);
    expect("value" in verdict && verdict.value.hostel_id).toBe(hostel);
  });

  it("UT-VAL-21 accepts each at its limit", () => {
    expect(
      fields({
        description: "d".repeat(1000),
        area_label: "Al",
        meeting_point: { lat: -90, lng: 180 },
        meeting_note: "n".repeat(200),
      }),
    ).toEqual([]);
  });
});

describe("UT-VAL-24 changes to an activity", () => {
  /** What's passed on once VALID is changed in its form, or each refused field's message. */
  function changed(
    changes: Partial<ActivityInput>,
    { going = 0, now = NOW } = {},
  ) {
    const input = { ...VALID, ...changes };
    const verdict = checkActivityChanges(input, VALID, now, going);
    return "value" in verdict ? verdict.value : messagesOf(verdict.problems);
  }
  const passesOn = (changes: object) => ({ activity_id: VALID.id, changes });

  it("UT-VAL-24 none: passes on nothing", () => {
    expect(changed({})).toEqual(passesOn({}));
    expect(changed({ title: ` ${VALID.title} ` })).toEqual(passesOn({}));
  });

  it.each<[Partial<ActivityInput>, object]>([
    [{ title: " Sunrise walk " }, { title: "Sunrise walk" }],
    [{ description: "" }, { description: null }],
    [{ start: "2027-01-15T18:30" }, { starts_at: "2027-01-15T18:30:00+00:00" }],
    [{ end: "2027-01-15T21:00" }, { ends_at: "2027-01-15T21:00:00+00:00" }],
    [{ max_participants: 8 }, { max_participants: 8 }],
    [
      { meeting_point: { lat: 38.7115, lng: -9.13 } },
      { meeting_point: { lat: 38.7115, lng: -9.13 } },
    ],
    [{ meeting_note: "" }, { meeting_note: null }],
  ])("UT-VAL-24 %j alone: passes on only that", (changes, passedOn) => {
    expect(changed(changes)).toEqual(passesOn(passedOn));
  });

  it("UT-VAL-24 only a point's latitude and longitude count", () => {
    const samePlace = { zoom: 12, lng: -9.13, lat: 38.7114 };
    expect(changed({ meeting_point: samePlace })).toEqual(passesOn({}));
  });

  it("UT-VAL-24 a time zone whose clocks differ moves both times", () => {
    expect(changed({ timezone: "Europe/Madrid" })).toEqual(
      passesOn({
        timezone: "Europe/Madrid",
        starts_at: "2027-01-15T18:00:00+01:00",
        ends_at: "2027-01-15T20:00:00+01:00",
      }),
    );
  });

  it("UT-VAL-24 a start left as it was isn't held to its limits, but one that moves is", () => {
    const tenMinutesBefore = { now: new Date("2027-01-15T17:50:00Z") };
    expect(changed({ title: "Night walk" }, tenMinutesBefore)).toEqual(
      passesOn({ title: "Night walk" }),
    );
    // London's clocks say the same as Lisbon's.
    expect(changed({ timezone: "Europe/London" }, tenMinutesBefore)).toEqual(
      passesOn({ timezone: "Europe/London" }),
    );
    // Six o'clock in Madrid was fifty minutes ago.
    for (const moved of [
      { start: "2027-01-15T18:04" },
      { timezone: "Europe/Madrid" },
    ])
      expect(changed(moved, tenMinutesBefore)).toEqual({
        starts_at: ACTIVITY_MESSAGES.too_soon,
      });
  });

  it("UT-VAL-24 fewer spaces than people going: refused, saying how many are", () => {
    expect(changed({ max_participants: 2 }, { going: 2 })).toEqual(
      passesOn({ max_participants: 2 }),
    );
    expect(changed({ max_participants: 2 }, { going: 3 })).toEqual({
      max_participants: "3 people are going, so keep at least 3 spaces.",
    });
    expect(changed({ max_participants: 0 }, { going: 1 })).toEqual({
      max_participants: "1 person is going, so keep at least 1 space.",
    });
  });

  it("UT-VAL-24 is held to every other rule for an activity", () => {
    expect(changed({ title: "ab", end: VALID.start }, { going: 3 })).toEqual({
      title: "This is too short",
      ends_at: ACTIVITY_MESSAGES.not_after_start,
    });
  });
});
