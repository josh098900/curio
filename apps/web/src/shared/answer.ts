import { ERROR_MESSAGES } from "@curio/contracts";
import { unstable_rethrow } from "next/navigation";
import { reportBrowserError } from "./browser-errors";

/**
 * What a server action answered, or UNAVAILABLE if it threw instead. Most often the connection
 * dropped, but the host can also have refused the call before any of Curio's code ran to report it.
 */
export async function answerOf<Answer>(call: Promise<Answer>) {
  try {
    return await call;
  } catch (error) {
    // Someone signed out is on their way to signing in.
    unstable_rethrow(error);
    reportBrowserError(error);
    return {
      ok: false,
      code: "UNAVAILABLE",
      message: ERROR_MESSAGES.UNAVAILABLE,
      fields: {},
    } as const;
  }
}
