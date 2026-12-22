"use server";

// The ID check's actions (T24; S18).
import { action, fieldsOf, noInput, type InputParser } from "@/server/action";
import { verifiedAccessToken } from "@/server/session";

const namedAccount: InputParser<{ account: string }> = (raw) => {
  const { account } = fieldsOf(raw);
  return typeof account === "string"
    ? { value: { account } }
    : { fields: { account: "invalid" } };
};

/**
 * Starts the person's ID check, or resumes their open one, and gives the page the secret that opens
 * Stripe's window. It works once: it's never stored, logged or put in a URL.
 *
 * `account` is whose account the page says this is. Signing in to another one in a second window
 * leaves the page naming the first, so nothing starts, the secret is null and the page reads itself
 * again: an ID belongs to one account.
 */
export const startVerification = action({
  input: namedAccount,
  run: async ({ user, input, backend }) => {
    if (input.account !== user.id) return { clientSecret: null };
    const { clientSecret } = (await backend.edgeFunction("verification/start", {
      client: "web",
    })) as { clientSecret: string };
    return { clientSecret };
  },
});

/** The short-lived access token the page's live connection carries (src/shared/realtime.ts). */
export const liveToken = action({
  input: noInput,
  run: () => verifiedAccessToken(),
});
