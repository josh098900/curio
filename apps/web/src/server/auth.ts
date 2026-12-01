import "server-only";
import {
  ERROR_MESSAGES,
  FIELD_RULE_MESSAGES,
  SIGN_IN_MESSAGES,
  type ErrorCode,
} from "@curio/contracts";
import {
  isAuthRetryableFetchError,
  type AuthError,
} from "@supabase/supabase-js";
import { fail, unavailable, type BackendFailureOutcome } from "./backend";
import { reportFailure, unexplained } from "./report";
import { createSupabase, type ServerSupabase } from "./supabase";

/**
 * Sign-in, as a sign-in action sees it: one call to Supabase Auth at most, which sets the session
 * cookie when it signs someone in (ADR-010). Like the backend calls, a refusal is thrown as a
 * BackendFailure holding one of Curio's codes, and anything else is UNAVAILABLE, reported.
 */
export type SignIn = {
  /** Emails a code and a sign-in link (S02). Auth checks the CAPTCHA token first. */
  requestCode(email: string, captchaToken: string): Promise<void>;
  /** Signs in with the emailed code (S03). */
  checkCode(email: string, code: string): Promise<void>;
  /**
   * Signs in with the emailed link's token (S04). Auth refuses a link that has expired or been
   * used as it does a wrong code, so that's INVALID_INPUT.
   */
  confirmLink(tokenHash: string): Promise<void>;
  /** Ends this browser's session, revoking its refresh token (S07; T18). */
  signOut(): Promise<void>;
};

function answer(
  code: ErrorCode,
  fields: Record<string, string> = {},
): BackendFailureOutcome {
  return { error: { code, message: ERROR_MESSAGES[code], fields } };
}

/**
 * Auth's refusal as one of Curio's codes (spec §14.4, "Sign-in refusals"), or null when it isn't
 * an answer someone can act on. Auth gives a wrong code and an expired one the same answer.
 */
function refusal(error: AuthError): BackendFailureOutcome | null {
  if (error.status === 429) return answer("RATE_LIMITED");
  if (error.code === "captcha_failed")
    return answer("INVALID_INPUT", {
      captcha: SIGN_IN_MESSAGES.captcha_failed,
    });
  if (error.code === "otp_expired")
    return answer("INVALID_INPUT", { code: SIGN_IN_MESSAGES.code_rejected });
  if (error.code === "email_address_invalid")
    return answer("INVALID_INPUT", { email: FIELD_RULE_MESSAGES.invalid });
  return null;
}

export function oneCallSignIn(supabase: ServerSupabase): SignIn {
  let called = false;
  async function call(
    name: string,
    attempt: () => Promise<{ error: AuthError | null }>,
  ) {
    if (called)
      throw new Error("A sign-in action makes exactly one call to Auth.");
    called = true;
    let error;
    try {
      ({ error } = await attempt());
    } catch (thrown) {
      return fail(unavailable, thrown, { backend_call: name });
    }
    if (!error) return;
    return fail(refusal(error) ?? unavailable, unexplained("AuthError"), {
      backend_call: name,
      http_status: error.status || undefined,
    });
  }

  return {
    requestCode: (email, captchaToken) =>
      call("auth/otp", () =>
        supabase.auth.signInWithOtp({
          email,
          options: { shouldCreateUser: true, captchaToken },
        }),
      ),
    checkCode: (email, code) =>
      call("auth/verify", () =>
        supabase.auth.verifyOtp({ email, token: code, type: "email" }),
      ),
    confirmLink: (tokenHash) =>
      call("auth/verify", () =>
        supabase.auth.verifyOtp({ token_hash: tokenHash, type: "email" }),
      ),
    signOut: () =>
      call("auth/logout", () => supabase.auth.signOut({ scope: "local" })),
  };
}

/**
 * Where to send someone to sign in with Google or Apple. Auth builds the address and keeps a PKCE
 * verifier in this browser's cookie, so only this browser can finish the sign-in (WEB-ACT-10).
 * Null when Auth's client can't be made.
 */
export async function oauthSignInAddress(
  provider: "google" | "apple",
  callback: string,
): Promise<string | null> {
  try {
    const supabase = await createSupabase();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: callback, skipBrowserRedirect: true },
    });
    if (error) throw error;
    return data.url;
  } catch (error) {
    await reportFailure(error, { backend_call: "auth/authorize" });
    return null;
  }
}

/**
 * Finishes a Google or Apple sign-in with the code Auth sent back, setting the session cookie.
 * False when Auth refuses it: a code from another browser, with no verifier here, or one already
 * used or expired (WEB-ACT-10).
 */
export async function finishOAuthSignIn(code: string): Promise<boolean> {
  try {
    const supabase = await createSupabase();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    // Auth failing to answer is a fault; a refusal is an answer.
    if (
      error &&
      (isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500)
    )
      await reportFailure(unexplained("AuthError"), {
        backend_call: "auth/token",
        http_status: error.status || undefined,
      });
    return !error;
  } catch (error) {
    await reportFailure(error, { backend_call: "auth/token" });
    return false;
  }
}
