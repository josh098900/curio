"use server";

// Discover's actions (T29, T32; S13 to S15), and joining and leaving (T34; S09, S10, S19, S22).
import { isPoint, isUuid } from "@curio/contracts";
import { action, fieldsOf, type InputParser } from "@/server/action";
import { searchNearby } from "@/server/activities";
import { readFilters, writeFilters } from "@/shared/filters";
import type { NearbySearch } from "@/shared/nearby";

/** Only what a time is written with: the database reports text it can't read at all as a fault. */
const TIMESTAMP = /^[\d:.TZ+-]+$/;

/** Whether these are filters just as they're written, with nothing in them to ignore. */
const areFilters = (given: unknown): given is string =>
  typeof given === "string" &&
  writeFilters(readFilters(new URLSearchParams(given))) === given;

const refuse = (field: keyof NearbySearch) => ({
  fields: { [field]: "invalid" as const },
});

const nearbySearch: InputParser<NearbySearch> = (raw) => {
  const { centre, filters, after } = fieldsOf(raw);
  if (!isPoint(centre)) return refuse("centre");
  if (!areFilters(filters)) return refuse("filters");
  if (after === null) return { value: { centre, filters, after } };
  const { starts_at, id } = fieldsOf(after);
  if (
    typeof starts_at !== "string" ||
    !TIMESTAMP.test(starts_at) ||
    !isUuid(id)
  )
    return refuse("after");
  return { value: { centre, filters, after: { starts_at, id } } };
};

/** Activities near a place someone chose or with other filters, and any search's next page (FR-ACT-02, FR-ACT-03). */
export const findActivities = action({
  input: nearbySearch,
  run: ({ input, backend }) => searchNearby(backend, input),
});

const oneActivity: InputParser<{ activity_id: string }> = (raw) => {
  const { id } = fieldsOf(raw);
  return isUuid(id)
    ? { value: { activity_id: id } }
    : { fields: { id: "invalid" } };
};

/** Takes a place in an activity (FR-ACT-05). Joining one they're already going to changes nothing. */
export const joinActivity = action({
  input: oneActivity,
  run: ({ input, backend }) => backend.rpc("join_activity", input),
});

/** Gives the place up again (FR-ACT-07). */
export const leaveActivity = action({
  input: oneActivity,
  run: ({ input, backend }) => backend.rpc("leave_activity", input),
});
