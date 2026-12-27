"use server";

// Discover's actions (T29; S13, S15).
import { isPoint, isUuid } from "@curio/contracts";
import { action, fieldsOf, type InputParser } from "@/server/action";
import { searchNearby } from "@/server/activities";
import type { NearbySearch } from "@/shared/nearby";

/** Only what a time is written with: the database reports text it can't read at all as a fault. */
const TIMESTAMP = /^[\d:.TZ+-]+$/;

const refuse = (field: keyof NearbySearch) => ({
  fields: { [field]: "invalid" as const },
});

const nearbySearch: InputParser<NearbySearch> = (raw) => {
  const { centre, after } = fieldsOf(raw);
  if (!isPoint(centre)) return refuse("centre");
  if (after === null) return { value: { centre, after } };
  const { starts_at, id } = fieldsOf(after);
  if (
    typeof starts_at !== "string" ||
    !TIMESTAMP.test(starts_at) ||
    !isUuid(id)
  )
    return refuse("after");
  return { value: { centre, after: { starts_at, id } } };
};

/** Activities near a place someone chose, and any search's next page (FR-ACT-02). */
export const findActivities = action({
  input: nearbySearch,
  run: ({ input, backend }) => searchNearby(backend, input),
});
