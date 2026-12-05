import assert from "node:assert/strict";
import { type DateOfBirth, toAgeBand } from "./age.ts";

const dob = (year: number, month: number, day: number): DateOfBirth => ({
  year,
  month,
  day,
});

const at = (iso: string) => new Date(iso);

Deno.test("UT-AGE-01 the 18th birthday is today", () => {
  assert.equal(
    toAgeBand(dob(2008, 6, 15), at("2026-06-15T00:00:00Z")),
    "18-24",
  );
});

Deno.test("UT-AGE-02 the 18th birthday is tomorrow", () => {
  assert.equal(
    toAgeBand(dob(2008, 6, 15), at("2026-06-14T00:00:00Z")),
    "under_18",
  );
});

Deno.test("UT-AGE-03 born on 29 February, checked on 28 February of a non-leap year they turn 18", () => {
  assert.equal(
    toAgeBand(dob(2008, 2, 29), at("2026-02-28T00:00:00Z")),
    "18-24",
  );
});

Deno.test("UT-AGE-04 born on 29 February, checked on 27 February", () => {
  assert.equal(
    toAgeBand(dob(2008, 2, 29), at("2026-02-27T00:00:00Z")),
    "under_18",
  );
});

Deno.test("UT-AGE-05 ages either side of each band edge", () => {
  const today = at("2026-06-15T00:00:00Z");
  // Born on 16 June, so each person is one year younger than 2026 minus their birth year.
  const age = (years: number) => toAgeBand(dob(2026 - years - 1, 6, 16), today);
  assert.equal(age(24), "18-24");
  assert.equal(age(25), "25-34");
  assert.equal(age(34), "25-34");
  assert.equal(age(35), "35-44");
  assert.equal(age(44), "35-44");
  assert.equal(age(45), "45-54");
  assert.equal(age(54), "45-54");
  assert.equal(age(55), "55+");
});

Deno.test("UT-AGE-06 age 100", () => {
  assert.equal(toAgeBand(dob(1926, 1, 1), at("2026-06-15T00:00:00Z")), "55+");
});

Deno.test("UT-AGE-07 a date of birth missing, malformed or in the future", () => {
  const today = at("2026-06-15T00:00:00Z");
  const refused: unknown[] = [
    null,
    undefined,
    {},
    { year: 1990, month: 5, day: null },
    { year: null, month: 5, day: 4 },
    { year: 1990, month: 5.5, day: 4 },
    { year: "1990", month: 5, day: 4 },
    { year: 1990, month: 13, day: 4 },
    { year: 1990, month: 0, day: 4 },
    { year: 1990, month: 4, day: 31 },
    { year: 1990, month: 2, day: 29 },
    { year: 1990, month: 5, day: 0 },
    { year: 2026, month: 6, day: 16 },
  ];
  for (const value of refused) {
    assert.throws(
      () => toAgeBand(value as DateOfBirth, today),
      `${JSON.stringify(value)} is refused`,
    );
  }
  assert.throws(() => toAgeBand(dob(1990, 5, 4), new Date(Number.NaN)));
});

Deno.test("UT-AGE-08 at 00:30 BST on the 18th birthday, still the day before in UTC", () => {
  // 00:30 BST on 15 June is 23:30 UTC on 14 June.
  assert.equal(
    toAgeBand(dob(2008, 6, 15), at("2026-06-14T23:30:00Z")),
    "18-24",
  );
  // At 09:59:59 UTC it's still 14 June even at UTC+14, so under 18.
  assert.equal(
    toAgeBand(dob(2008, 6, 15), at("2026-06-14T09:59:59Z")),
    "under_18",
  );
});
