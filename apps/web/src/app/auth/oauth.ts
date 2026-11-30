import { NextResponse, type NextRequest } from "next/server";
import { finishOAuthSignIn, oauthSignInAddress } from "@/server/auth";
import { safeNextPath, SIGN_IN_PATH } from "@/shared/navigation";

/** What S02 shows when a Google or Apple sign-in didn't finish (WEB-ACT-10). */
export const OAUTH_FAILED = "oauth";

/**
 * A redirect that sets or may set the session cookie, which no cache may keep (T13's security
 * review). See other (303), so the browser follows it with a GET.
 */
function redirectTo(target: URL) {
  const response = NextResponse.redirect(target, 303);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

function signInAgain(request: NextRequest, next: string | null) {
  const target = new URL(SIGN_IN_PATH, request.url);
  target.searchParams.set("error", OAUTH_FAILED);
  if (next) target.searchParams.set("next", next);
  return redirectTo(target);
}

/**
 * GET /auth/google and /auth/apple: sends the browser to Auth, which sends it on to the provider.
 * It sets only the PKCE verifier cookie, which ties the callback to this browser, so following a
 * link here from another site signs nobody in (decided on 17 November, T17's plan). `next` is
 * kept only if it's a path on Curio (WEB-ACT-09).
 */
export async function startOAuth(
  request: NextRequest,
  provider: "google" | "apple",
) {
  const next = safeNextPath(request.nextUrl.searchParams.get("next"));
  const callback = new URL("/auth/callback", request.url);
  if (next) callback.searchParams.set("next", next);
  const address = await oauthSignInAddress(provider, callback.href);
  return address ? redirectTo(new URL(address)) : signInAgain(request, next);
}

/**
 * GET /auth/callback: finishes the sign-in with the code Auth sends back. A provider's error, a
 * missing code, or a code this browser has no verifier for goes back to S02 with a message
 * (WEB-ACT-10); `next` is checked again, since anyone can write this address (WEB-ACT-09).
 */
export async function finishOAuth(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNextPath(params.get("next"));
  const code = params.get("code");
  const signedIn =
    code !== null && !params.has("error") && (await finishOAuthSignIn(code));
  return signedIn
    ? redirectTo(new URL(next ?? "/", request.url))
    : signInAgain(request, next);
}
