import "server-only";
import type { ErrorCode } from "@curio/contracts";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import {
  safeNextPath,
  SIGN_IN_PATH,
  SIGNED_OUT_PATH,
  withNext,
} from "@/shared/navigation";
import type { LiveToken } from "@/shared/realtime";
import {
  holdsForeignToken,
  SESSION_COOKIE,
  storedAccessToken,
} from "@/shared/session-cookie";
import { TIMED_OUT, withinSupabaseTimeout } from "@/shared/supabase-settings";
import { createSupabase, type ServerSupabase } from "./supabase";

/** The signed-in user, as the rest of the app sees them: their id and nothing else. */
export type SessionUser = { id: string };

export type SessionCheck =
  | { user: SessionUser; email: string | null }
  | { signedOut: true }
  | { unavailable: true };

/**
 * Who the session cookie belongs to, verified. getClaims() checks the access token's
 * signature against the project's published keys, refreshing an expiring session first, so a
 * forged or tampered cookie, or one whose refresh token has expired or been revoked, counts as
 * signed out (WEB-ACT-02). getSession() would read the cookie without checking it, so it's never
 * called (WEB-ACT-03).
 *
 * A token stays valid until it expires, so a session signed out on another device keeps working
 * until then. Suspension and deletion don't rely on ending sessions: the functions
 * that act, and the access rules, check the account's status in the database.
 */
export async function checkSession(
  supabase: ServerSupabase,
): Promise<SessionCheck> {
  if (holdsForeignToken((await cookies()).getAll())) return { signedOut: true };
  try {
    // A refresh and its retries get 15 seconds in all.
    const answer = await withinSupabaseTimeout(supabase.auth.getClaims());
    if (answer === TIMED_OUT) return { unavailable: true };
    const { data, error } = answer;
    // Auth couldn't be reached, or is refusing refreshes because too many arrived from the web
    // server's address: neither is the same as being signed out.
    if (error && (isAuthRetryableFetchError(error) || error.status === 429))
      return { unavailable: true };
    const claims = data?.claims;
    // Anonymous sign-ins are off (T17), so an anonymous session never counts, should they ever be
    // switched on: it would get the authenticated role.
    if (
      error ||
      typeof claims?.sub !== "string" ||
      claims.role !== "authenticated" ||
      claims.is_anonymous === true
    )
      return { signedOut: true };
    return {
      user: { id: claims.sub },
      email: typeof claims.email === "string" ? claims.email : null,
    };
  } catch {
    // getClaims() throws, rather than returning an error, only for a token it can't read at all:
    // a payload that isn't JSON, or an algorithm that doesn't fit its key. Network failures come
    // back as retryable errors above, so this is a bad cookie, not an outage.
    return { signedOut: true };
  }
}

/**
 * The signed-in user for a server component, or null when nobody is. Every page and data access
 * function asks again, since src/proxy.ts never decides who's signed in (WEB-ACT-11). Asked once
 * per request: the layout and the page share the answer.
 */
export async function currentUser(): Promise<SessionUser | null> {
  const session = await checkedSession();
  if ("unavailable" in session)
    throw new Error("UNAVAILABLE" satisfies ErrorCode);
  return "user" in session ? session.user : null;
}

/** The request's session, checked once: currentUser() and signedInAddress() share it. */
const checkedSession = cache(async () => checkSession(await createSupabase()));

/**
 * The address the signed-in person's session belongs to, from its verified claims, never a URL:
 * S07 names it, since a forwarded sign-in link could have signed in someone else (T17).
 */
export async function signedInAddress(): Promise<string | null> {
  const session = await checkedSession();
  return "user" in session ? session.email : null;
}

/**
 * The session's access token, for the browser's live connection: the session cookie is HttpOnly, so page scripts can't read it themselves. It lasts 15
 * minutes at most, and the refresh token never leaves the server. The token read from the cookie is
 * itself verified, so what's handed over is what was checked. For a server action, whose session
 * action() has checked and, if it was about to expire, refreshed.
 */
export async function verifiedAccessToken(): Promise<LiveToken> {
  const token = storedAccessToken((await cookies()).getAll());
  if (!token) throw new Error("The session has no access token.");
  const answer = await withinSupabaseTimeout(
    (await createSupabase()).auth.getClaims(token),
  );
  if (answer === TIMED_OUT || !answer.data)
    throw new Error("The access token couldn't be verified.");
  return { token, expiresAt: answer.data.claims.exp * 1000 };
}

/**
 * AuthGuard: a page only signed-in people may see
 * calls this with its own path. It returns the user, or sends the person away and never returns:
 * to S56 "You've been signed out" if they came with a session that no longer works, and straight
 * to sign-in if they came with none. Either way, `next` brings them back, if it's a path on
 * Curio itself.
 */
export async function requireUser(path: string): Promise<SessionUser> {
  const user = await currentUser();
  if (user) return user;
  return sendToSignIn(path, await cameWithSession());
}

/**
 * Whether the request came with a session cookie, working or not. An action asks before checking
 * the session, since a refresh that fails deletes the cookie.
 */
export async function cameWithSession(): Promise<boolean> {
  return (await cookies())
    .getAll()
    .some(({ name }) => SESSION_COOKIE.test(name));
}

/**
 * Sends someone who isn't signed in to S56 if they came with a session that no longer works, and
 * straight to sign-in if they came with none, never returning. `next` brings them back to `path`,
 * if it's a path on Curio itself. Pages use it through requireUser(), and actions directly.
 */
export function sendToSignIn(path: string | null, hadSession: boolean): never {
  redirect(
    withNext(hadSession ? SIGNED_OUT_PATH : SIGN_IN_PATH, safeNextPath(path)),
  );
}
