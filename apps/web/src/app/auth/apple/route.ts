import type { NextRequest } from "next/server";
import { startOAuth } from "../oauth";

/** Sign in with Apple, only while APPLE_SIGN_IN is on (ADR-010, FR-ACC-06). */
export function GET(request: NextRequest) {
  if (process.env.APPLE_SIGN_IN !== "on")
    return new Response(null, { status: 404 });
  return startOAuth(request, "apple");
}
