// Fakes for Supabase's Auth, Data API and Edge Functions, so the session and server action tests
// run the real @supabase/ssr and supabase-js code with nothing on the network. Tokens are signed
// here with WebCrypto, the way Supabase's asymmetric signing keys sign them.
import { vi } from "vitest";

export const SUPABASE_URL = "https://abcdefghijklmnopqrst.supabase.co";
export const PUBLISHABLE_KEY = "sb_publishable_test";
/** @supabase/ssr's cookie name for the project above. */
export const COOKIE_NAME = "sb-abcdefghijklmnopqrst-auth-token";
export const USER_ID = "4b1e2f0a-5c3d-4e6f-8a9b-0c1d2e3f4a5b";

/** The time every test pins: Sunday 10 January 2027, 12:00 UTC. */
export const NOW = new Date("2027-01-10T12:00:00Z");
const nowSeconds = Math.floor(NOW.getTime() / 1000);

export function pinTheClock() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
}

export function useSupabaseSettings() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_URL);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", PUBLISHABLE_KEY);
}

const base64url = (value: string | ArrayBuffer) =>
  Buffer.from(
    typeof value === "string" ? value : new Uint8Array(value),
  ).toString("base64url");

export type SigningKey = {
  privateKey: CryptoKey;
  jwk: JsonWebKey & { kid: string };
};

/** A P-256 signing key with a fresh key id, so supabase-js's key cache never mixes up tests. */
export async function signingKey(): Promise<SigningKey> {
  const { privateKey, publicKey } = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const jwk = await crypto.subtle.exportKey("jwk", publicKey);
  return {
    privateKey,
    jwk: { ...jwk, kid: crypto.randomUUID(), alg: "ES256", use: "sig" },
  };
}

export function claims(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    iss: `${SUPABASE_URL}/auth/v1`,
    sub: USER_ID,
    aud: "authenticated",
    role: "authenticated",
    iat: nowSeconds - 60,
    exp: nowSeconds + 3600,
    session_id: "5d6e7f80-9a0b-4c1d-8e2f-3a4b5c6d7e8f",
    is_anonymous: false,
    ...overrides,
  };
}

/** An ES256 token, signed by `key` and naming `kid` as its key. */
export async function es256Token(
  key: SigningKey,
  payload: Record<string, unknown>,
  kid = key.jwk.kid,
): Promise<string> {
  const header = { alg: "ES256", typ: "JWT", kid };
  const signed = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key.privateKey,
    new TextEncoder().encode(signed),
  );
  return `${signed}.${base64url(signature)}`;
}

/** An HS256 token signed with a secret nobody else has. */
export async function hs256Token(
  payload: Record<string, unknown>,
): Promise<string> {
  const secret = await crypto.subtle.generateKey(
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = `${base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${base64url(JSON.stringify(payload))}`;
  const signature = await crypto.subtle.sign(
    "HMAC",
    secret,
    new TextEncoder().encode(signed),
  );
  return `${signed}.${base64url(signature)}`;
}

/**
 * Session cookies whose HS256 token Node's lenient decoding reads differently from supabase-js's,
 * which reads overlong UTF-8: C1 BB as "{" and C0 A2 as a quote, where Node reads neither. One has
 * the overlong brace in the token's header, one in the session's JSON, and one a header that reads
 * to Node as {"alg":"ES256","kid":"k","p":"…"} and to supabase-js with a second alg, HS256.
 */
export async function craftedSessionCookies(
  payload: Record<string, unknown>,
): Promise<{ name: string; value: string }[]> {
  const brace = Buffer.from([0xc1, 0xbb]);
  const quote = Buffer.from([0xc0, 0xa2]);
  const [, body, signature] = (await hs256Token(payload)).split(".");
  const withHeader = (bytes: Buffer) =>
    sessionCookie(`${bytes.toString("base64url")}.${body}.${signature}`);
  const session = sessionCookie(await hs256Token(payload)).value;
  const json = Buffer.from(session.slice("base64-".length), "base64url");
  const smuggled = [
    '{"alg":"ES256","kid":"k","p":"x',
    ",",
    "alg",
    ":",
    "HS256",
    ",",
    "q",
    ":",
    'y"}',
  ];
  return [
    withHeader(
      Buffer.concat([brace, Buffer.from('"alg":"HS256","typ":"JWT"}')]),
    ),
    {
      name: COOKIE_NAME,
      value: `base64-${Buffer.concat([brace, json.subarray(1)]).toString("base64url")}`,
    },
    withHeader(
      Buffer.concat(
        smuggled.flatMap((text, i) =>
          i ? [quote, Buffer.from(text)] : [Buffer.from(text)],
        ),
      ),
    ),
  ];
}

/** A token with any header and payload text and a meaningless signature. */
export function unsignedToken(
  header: Record<string, unknown>,
  payload: string,
): string {
  return `${base64url(JSON.stringify(header))}.${base64url(payload)}.${base64url("signature")}`;
}

/** Swaps a signed token's payload, keeping its header and signature. */
export function tampered(
  token: string,
  payload: Record<string, unknown>,
): string {
  const [header, , signature] = token.split(".");
  return `${header}.${base64url(JSON.stringify(payload))}.${signature}`;
}

/** The session cookie @supabase/ssr writes, for a session holding these tokens. */
export function sessionCookie(
  accessToken: string,
  { refreshToken = "refresh-token-1", expiresAt = nowSeconds + 3600 } = {},
): { name: string; value: string } {
  const session = {
    access_token: accessToken,
    token_type: "bearer",
    expires_in: expiresAt - nowSeconds,
    expires_at: expiresAt,
    refresh_token: refreshToken,
    user: { id: USER_ID, aud: "authenticated", role: "authenticated" },
  };
  return {
    name: COOKIE_NAME,
    value: `base64-${base64url(JSON.stringify(session))}`,
  };
}

/**
 * A signed-in session, good for an hour from `now`: its key, its access token, its cookie and the key
 * set Auth publishes.
 */
export async function signedIn(now = NOW) {
  const key = await signingKey();
  const seconds = Math.floor(now.getTime() / 1000);
  const expiresAt = seconds + 3600;
  const accessToken = await es256Token(
    key,
    claims({ iat: seconds - 60, exp: expiresAt }),
  );
  return {
    key,
    accessToken,
    cookie: sessionCookie(accessToken, { expiresAt }),
    keys: [key.jwk],
  };
}

/** A fresh session from Auth's token endpoint, as a refresh returns it. */
export function refreshedSession(accessToken: string) {
  return {
    access_token: accessToken,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: nowSeconds + 3600,
    refresh_token: "refresh-token-2",
    user: { id: USER_ID, aud: "authenticated", role: "authenticated" },
  };
}

export type FakeCall = {
  method: string;
  path: string;
  authorization: string | null;
  /** The x-request-id it carried. */
  requestId: string | null;
  body: string;
};

type Responder = (
  call: FakeCall,
  request: Request,
  /** The caller's own signal. A Request's copy can miss the abort once garbage is collected. */
  signal: AbortSignal | undefined,
) => Response | Promise<Response>;

/** A route that never answers, until the request is aborted. */
export const hangs: Responder = (_call, request, signal = request.signal) =>
  new Promise((_resolve, reject) =>
    signal.addEventListener("abort", () => reject(signal.reason)),
  );

export type FakeNetwork = {
  calls: FakeCall[];
  /**
   * The calls a server action makes: to the Data API, an Edge Function or Storage, or, for a
   * sign-in action, to Auth's code, verify and logout endpoints.
   */
  backendCalls(): FakeCall[];
};

/** The paths backendCalls() counts. */
const BACKEND =
  /^\/(rest\/v1|functions\/v1|storage\/v1)\/|^\/auth\/v1\/(otp|verify|logout)\b/;

/**
 * Replaces fetch for the test. Auth's key set, token, user, code (`otp`), verify and logout
 * endpoints answer as given; the Data API, Edge Functions and Storage answer through `rpc`,
 * `edgeFunction` and `storage`, by default 200, as Auth's code and logout endpoints do.
 */
export function fakeNetwork(
  routes: {
    keys?: JsonWebKey[];
    token?: Responder;
    user?: Responder;
    otp?: Responder;
    verify?: Responder;
    logout?: Responder;
    rpc?: Responder;
    edgeFunction?: Responder;
    storage?: Responder;
  } = {},
): FakeNetwork {
  const calls: FakeCall[] = [];
  const ok = () => Response.json(true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      const call: FakeCall = {
        method: request.method,
        path: url.pathname + url.search,
        authorization: request.headers.get("authorization"),
        requestId: request.headers.get("x-request-id"),
        body: request.body ? await request.text() : "",
      };
      calls.push(call);
      if (url.origin !== SUPABASE_URL)
        throw new Error(`Unexpected request to ${url.origin}`);
      const answer = (responder: Responder) =>
        responder(call, request, init?.signal ?? undefined);
      if (url.pathname === "/auth/v1/.well-known/jwks.json")
        return Response.json({ keys: routes.keys ?? [] });
      if (url.pathname === "/auth/v1/token")
        return answer(routes.token ?? refused);
      if (url.pathname === "/auth/v1/user")
        return answer(routes.user ?? refused);
      if (url.pathname === "/auth/v1/otp")
        return answer(routes.otp ?? (() => Response.json({})));
      if (url.pathname === "/auth/v1/verify")
        return answer(routes.verify ?? refused);
      if (url.pathname === "/auth/v1/logout")
        return answer(
          routes.logout ?? (() => new Response(null, { status: 204 })),
        );
      if (url.pathname.startsWith("/rest/v1/")) return answer(routes.rpc ?? ok);
      if (url.pathname.startsWith("/functions/v1/"))
        return answer(routes.edgeFunction ?? ok);
      if (url.pathname.startsWith("/storage/v1/"))
        return answer(routes.storage ?? ok);
      throw new Error(`Unexpected request to ${url.pathname}`);
    }),
  );
  return {
    calls,
    backendCalls: () => calls.filter(({ path }) => BACKEND.test(path)),
  };
}

/** Auth refusing a token or refresh token, as it does a forged, expired or revoked one. */
export function refused(): Response {
  return Response.json(
    {
      code: 403,
      error_code: "bad_jwt",
      msg: "invalid JWT: unable to parse or verify signature",
    },
    { status: 403 },
  );
}

/** Auth refusing with this status and error code, in its own words, which must go no further. */
export function authRefuses(status: number, errorCode: string): Responder {
  return () =>
    Response.json(
      { code: status, error_code: errorCode, msg: "Auth's own words" },
      { status },
    );
}

/** Auth's verify or token endpoint signing someone in. */
export async function givesASession(): Promise<Responder> {
  const { accessToken } = await signedIn();
  return () => Response.json(refreshedSession(accessToken));
}

/** A sign-in link's token, as Auth makes one for the web's sign-in emails. */
export const LINK_TOKEN = `pkce_${"a1".repeat(28)}`;

export type CookieJar = {
  getAll(): { name: string; value: string }[];
  set(name: string, value: string, options?: Record<string, unknown>): void;
  written: { name: string; value: string; options?: Record<string, unknown> }[];
};

/** What next/headers' cookies() returns, for a request carrying these cookies. */
export function cookieJar(
  initial: { name: string; value: string }[] = [],
): CookieJar {
  const jar = new Map(initial.map(({ name, value }) => [name, value]));
  const written: CookieJar["written"] = [];
  return {
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set(name, value, options) {
      written.push({ name, value, options });
      if (value) jar.set(name, value);
      else jar.delete(name);
    },
    written,
  };
}

/** Where a redirect thrown by next/navigation sends the browser, or null for any other error. */
export function redirectTarget(error: unknown): string | null {
  const digest = (error as { digest?: unknown } | null)?.digest;
  if (typeof digest !== "string" || !digest.startsWith("NEXT_REDIRECT"))
    return null;
  return digest.split(";")[2] ?? null;
}
