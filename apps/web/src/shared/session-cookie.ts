// Reads Supabase's session cookie, for the data access layer (src/server) and src/proxy.ts. Apart
// from supabase-settings.ts, which the browser loads too: this needs Node's Buffer.
import { supabaseSettings } from "./supabase-settings";

/** The session cookie's name, whole or in chunks, as @supabase/ssr writes it: sb-<ref>-auth-token. */
export const SESSION_COOKIE = /^sb-[a-z0-9]+-auth-token(\.\d+)?$/;

/**
 * Whether the project's session cookie holds an access token getClaims() can check only by asking
 * Auth: one claiming a symmetric (HS*) algorithm, or no key id. Curio's projects sign with ES256
 * (T17), so no real session holds one, and a forged cookie that did would send every page's check
 * to Auth from the web server's own address, whose limits all its users share (T15). Such a session
 * counts as signed out without asking. So does a cookie this can't read exactly as supabase-js
 * would, which a forger could otherwise craft to read as ES256 here and HS256 there; supabase-js
 * finds no session in one it can't read, so no real session is affected. Nothing else is refused
 * here: a token naming a key id Auth doesn't publish still sends getClaims() to Auth, for the key
 * set and then getUser.
 */
export function holdsForeignToken(cookies: Cookie[]): boolean {
  try {
    const token = storedAccessToken(cookies);
    if (token === null) return false;
    const header = JSON.parse(strictBase64url(token.split(".")[0]));
    return (
      typeof header.alg !== "string" ||
      header.alg.startsWith("HS") ||
      !header.kid
    );
  } catch {
    return true;
  }
}

type Cookie = { name: string; value: string };

/**
 * The access token in the project's session cookie, unchecked, or null when there's no session.
 * Throws for a cookie it can't read.
 *
 * Only this project's cookie counts, read as @supabase/ssr reads it: whole, or else its chunks .0,
 * .1, … joined in order up to the first one missing. Its name is supabase-js's storage key,
 * sb-<the first label of the project's host>-auth-token, so sb-127-auth-token for the local stack.
 */
export function storedAccessToken(cookies: Cookie[]): string | null {
  const settings = supabaseSettings();
  if (!settings) return null;
  const name = `sb-${new URL(settings.url).hostname.split(".")[0]}-auth-token`;
  const valueOf = (cookieName: string) =>
    cookies.find((cookie) => cookie.name === cookieName)?.value;
  let stored = valueOf(name);
  if (!stored) {
    stored = "";
    for (let i = 0; valueOf(`${name}.${i}`); i++)
      stored += valueOf(`${name}.${i}`);
  }
  if (!stored) return null;
  const session = stored.startsWith("base64-")
    ? strictBase64url(stored.slice("base64-".length))
    : stored;
  const token: unknown = JSON.parse(session).access_token;
  if (typeof token !== "string") throw new Error("The session has no token.");
  return token;
}

/**
 * Base64url text, decoded only where supabase-js's decoder would read the same: that one reads
 * overlong UTF-8, such as C0 A2 for a quote, which Node's replaces, so any text that isn't valid
 * UTF-8 is refused.
 */
function strictBase64url(text: string): string {
  return new TextDecoder("utf-8", { fatal: true }).decode(
    Buffer.from(text, "base64url"),
  );
}
