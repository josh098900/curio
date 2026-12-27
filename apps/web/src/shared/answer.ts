import { ERROR_MESSAGES } from "@curio/contracts";
import { unstable_rethrow } from "next/navigation";

/** What a server action answered, or UNAVAILABLE if the connection dropped, which makes it throw. */
export async function answerOf<Answer>(call: Promise<Answer>) {
  try {
    return await call;
  } catch (error) {
    // Someone signed out is on their way to signing in.
    unstable_rethrow(error);
    return {
      ok: false,
      code: "UNAVAILABLE",
      message: ERROR_MESSAGES.UNAVAILABLE,
      fields: {},
    } as const;
  }
}
