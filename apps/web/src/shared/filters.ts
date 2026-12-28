import { CATEGORIES } from "@curio/contracts";
import type { Category } from "./categories";

// What Discover looks for (FR-ACT-03), kept in its address and sent to the server as the address
// has it, so one reader checks both.

/** The days to pick from, each by the calendar at the place searched. */
export const DAYS = { today: "Today", tomorrow: "Tomorrow", week: "This week" };
export const HOSTS = { hostel: "Hostels", traveller: "Travellers" };
export const DISTANCES_KM = [1, 5, 10, 25, 50];
const USUAL_DISTANCE_KM = 25;

export type Filters = {
  /** Null for any day, and "dates" for those from `from` to `to`. */
  when: keyof typeof DAYS | "dates" | null;
  /** The first and last dates, such as 2027-01-12, both included. "" for no limit. */
  from: string;
  to: string;
  /** None means all. */
  categories: Category[];
  distanceKm: number;
  /** Null for anyone. */
  host: keyof typeof HOSTS | null;
};

/** What an address gives, if it's one of the names: anyone can write one. */
export const nameIn = <Name extends string>(
  names: Record<Name, string>,
  given: string | null,
) => (given !== null && Object.hasOwn(names, given) ? (given as Name) : null);

/** The date an address gives, or "" if that isn't one, as 30 February isn't. */
function dateIn(address: URLSearchParams, name: string) {
  const given = address.get(name) ?? "";
  const time = Date.parse(given);
  // The database takes years 1 to 9999. Others are 0000 or start with a sign, which sorts before it.
  if (given < "0001" || Number.isNaN(time)) return "";
  return new Date(time).toISOString().startsWith(`${given}T`) ? given : "";
}

/** The filters in an address. Anything in it that isn't one is ignored. */
export function readFilters(address: URLSearchParams): Filters {
  const dates = [dateIn(address, "from"), dateIn(address, "to")];
  // Either way round, they're the days between.
  if (dates.every(Boolean)) dates.sort();
  const [from, to] = dates;
  const distanceKm = Number(address.get("within"));
  return {
    when: nameIn(DAYS, address.get("when")) ?? (from || to ? "dates" : null),
    from,
    to,
    categories: CATEGORIES.filter((category) =>
      address.getAll("category").includes(category),
    ),
    distanceKm: DISTANCES_KM.includes(distanceKm)
      ? distanceKm
      : USUAL_DISTANCE_KM,
    host: nameIn(HOSTS, address.get("host")),
  };
}

export const NO_FILTERS = readFilters(new URLSearchParams());

/** The filters as an address has them. The same ones, once read, are always the same words. */
export function writeFilters({
  when,
  from,
  to,
  categories,
  distanceKm,
  host,
}: Filters): string {
  const address = new URLSearchParams();
  if (when === "dates") {
    if (from) address.set("from", from);
    if (to) address.set("to", to);
  } else if (when) address.set("when", when);
  for (const category of categories) address.append("category", category);
  if (distanceKm !== USUAL_DISTANCE_KM)
    address.set("within", String(distanceKm));
  if (host) address.set("host", host);
  return address.toString();
}

export const countFilters = ({ when, categories, distanceKm, host }: Filters) =>
  [when, categories.length > 0, distanceKm !== USUAL_DISTANCE_KM, host].filter(
    Boolean,
  ).length;
