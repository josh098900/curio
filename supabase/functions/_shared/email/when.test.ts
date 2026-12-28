import assert from "node:assert/strict";
import { whenOf } from "./when.ts";

// In July, Lisbon is an hour ahead of UTC and Madrid two.
const evening = {
  startsAt: new Date("2027-07-15T18:30:00+00:00"),
  endsAt: new Date("2027-07-15T20:00:00+00:00"),
};

Deno.test("UT-TIME-01 times are on the activity's own clocks, with the zone named", () => {
  assert.equal(
    whenOf({ ...evening, timezone: "Europe/Lisbon" }),
    "Thu 15 Jul, 7:30 pm to 9:00 pm, Lisbon time",
  );
  assert.equal(
    whenOf({ ...evening, timezone: "America/Argentina/Buenos_Aires" }),
    "Thu 15 Jul, 3:30 pm to 5:00 pm, Buenos Aires time",
  );
});

Deno.test("UT-TIME-01 midnight and midday", () => {
  assert.equal(
    whenOf({
      startsAt: new Date("2027-01-10T00:05:00Z"),
      endsAt: new Date("2027-01-10T12:00:00Z"),
      timezone: "Europe/Lisbon",
    }),
    "Sun 10 Jan, 12:05 am to 12:00 pm, Lisbon time",
  );
});

Deno.test("UT-TIME-01 a time zone Deno doesn't know shows in UTC, and says so", () => {
  assert.equal(
    whenOf({ ...evening, timezone: "Europe/Atlantis" }),
    "Thu 15 Jul, 6:30 pm to 8:00 pm, UTC time",
  );
});

Deno.test("UT-TIME-02 an activity that crosses midnight shows both dates", () => {
  assert.equal(
    whenOf({
      startsAt: new Date("2027-07-15T21:00:00Z"),
      endsAt: new Date("2027-07-15T22:30:00Z"),
      timezone: "Europe/Madrid",
    }),
    "Thu 15 Jul, 11:00 pm to Fri 16 Jul, 12:30 am, Madrid time",
  );
});
