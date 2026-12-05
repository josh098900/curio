// The age check on a verified date of birth. The date stays in memory: nothing here logs it or
// puts it in an error message.

/** The bands the profiles table stores. */
export type AgeBand = "18-24" | "25-34" | "35-44" | "45-54" | "55+";

/** A date of birth as Stripe reports it; any part may be missing. */
export type DateOfBirth = {
  year: number | null;
  month: number | null;
  day: number | null;
};

// UTC+14 reaches each new day first, so nobody is refused as under 18 once their 18th birthday
// has started where they are. Someone far to the west may pass up to a day early.
const EARLIEST_OFFSET_MS = 14 * 60 * 60 * 1000;

const isWhole = (n: unknown): n is number => Number.isInteger(n);

const isLeapYear = (year: number) =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/**
 * The age band on the date at UTC+14 at `today`, or `under_18`. Throws, so nothing is applied,
 * when the date of birth is missing, isn't a real date or is in the future.
 */
export function toAgeBand(
  dob: DateOfBirth | null | undefined,
  today: Date,
): AgeBand | "under_18" {
  const { year, month, day } = dob ?? {};
  if (!isWhole(year) || !isWhole(month) || !isWhole(day)) {
    throw new Error("The date of birth is missing or malformed");
  }
  const born = new Date(0);
  born.setUTCFullYear(year, month - 1, day);
  if (born.getUTCMonth() !== month - 1 || born.getUTCDate() !== day) {
    throw new Error("The date of birth is missing or malformed");
  }

  const now = new Date(today.getTime() + EARLIEST_OFFSET_MS);
  if (Number.isNaN(now.getTime())) throw new Error("The date is invalid");
  const [y, m, d] = [
    now.getUTCFullYear(),
    now.getUTCMonth() + 1,
    now.getUTCDate(),
  ];
  if (year > y || (year === y && (month > m || (month === m && day > d)))) {
    throw new Error("The date of birth is in the future");
  }

  // A 29 February birthday falls on 28 February in years without one.
  const birthday = month === 2 && day === 29 && !isLeapYear(y) ? 28 : day;
  const age = y - year - (m < month || (m === month && d < birthday) ? 1 : 0);

  if (age < 18) return "under_18";
  if (age < 25) return "18-24";
  if (age < 35) return "25-34";
  if (age < 45) return "35-44";
  if (age < 55) return "45-54";
  return "55+";
}
