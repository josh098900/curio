"use server";

// Creating an activity (T27; S24) and changing one (T35; S26).
import {
  checkActivity,
  checkActivityChanges,
  messagesOf,
  type CreateActivityArgs,
  type UpdateActivityArgs,
} from "@curio/contracts";
import { action, fieldsOf, type InputParser } from "@/server/action";

/** Longer than the web server's and the database's clocks differ by, and shorter than any edit. */
const CLOCKS_AGREE_WITHIN_MS = 1000;

const newActivity: InputParser<CreateActivityArgs> = (raw) => {
  const verdict = checkActivity(fieldsOf(raw), new Date());
  return "value" in verdict
    ? verdict
    : { messages: messagesOf(verdict.problems) };
};

/**
 * S24: publishes an activity (FR-ACT-01). The form makes its id, so a retry whose first answer was
 * lost gets back the activity already made, as it was first sent, rather than a second one.
 */
export const createActivity = action({
  input: newActivity,
  run: async ({ input, backend }) => {
    const askedAt = Date.now();
    const activity = await backend.rpc("create_activity", input);
    return {
      id: activity.id,
      madeEarlier:
        Date.parse(activity.created_at) < askedAt - CLOCKS_AGREE_WITHIN_MS,
    };
  },
});

const changedActivity: InputParser<UpdateActivityArgs> = (raw) => {
  const { input, original } = fieldsOf(raw);
  const verdict = checkActivityChanges(
    fieldsOf(input),
    fieldsOf(original),
    new Date(),
  );
  return "value" in verdict
    ? verdict
    : { messages: messagesOf(verdict.problems) };
};

/** S26: saves what its host changed about an activity, and nothing else (FR-ACT-09). */
export const updateActivity = action({
  input: changedActivity,
  run: ({ input, backend }) => backend.rpc("update_activity", input),
});
