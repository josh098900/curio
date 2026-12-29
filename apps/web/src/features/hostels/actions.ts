"use server";

// The hostels' actions (T36; S40).
import { checkHostel } from "@curio/contracts";
import { action, fieldsOf } from "@/server/action";

/**
 * S40: applies to register a hostel (FR-HOS-01), which an admin then reviews. While it's pending,
 * the same details sent again change nothing, so a retry whose first answer was lost is safe.
 */
export const applyHostel = action({
  input: (raw) => checkHostel(fieldsOf(raw)),
  run: async ({ input, backend }) => {
    await backend.rpc("apply_hostel", { details: input });
  },
});
