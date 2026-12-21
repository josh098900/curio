import "server-only";
import { oneCallBackend } from "./backend";
import { requireUser } from "./session";
import { createSupabase } from "./supabase";

/** Where the signed-in person's own ID check stands, as S18 shows it. */
export type MyVerification = {
  status:
    | "unverified"
    | "pending"
    | "requires_input"
    | "verified"
    | "revoked"
    | "refused";
  /** A submitted check is being looked at, so no new one can start. */
  checking: boolean;
  /** Why the latest check failed, or the refusal is final. */
  reason: string | null;
  triesLeft: number;
  /** Until the next try comes back, rounded up; null with every try left. */
  nextTryInHours: number | null;
};

const HOUR_MS = 60 * 60 * 1000;

/**
 * The caller's own ID check, through my_verification(), which alone shows the tries left and why a
 * refusal is final. Anyone signed out goes to sign in, and comes back to S18.
 */
export async function myVerification(
  now: Date = new Date(),
): Promise<MyVerification> {
  await requireUser("/verify");
  const [row] = await oneCallBackend(await createSupabase()).rpc(
    "my_verification",
    {},
  );
  // The generated types leave out that these two can be null.
  const { reason, next_try_at: nextTryAt } = row as {
    reason: string | null;
    next_try_at: string | null;
  };
  return {
    status: row.status as MyVerification["status"],
    checking: row.checking,
    reason,
    triesLeft: row.tries_left,
    nextTryInHours:
      nextTryAt === null
        ? null
        : Math.max(
            1,
            Math.ceil((Date.parse(nextTryAt) - now.getTime()) / HOUR_MS),
          ),
  };
}
