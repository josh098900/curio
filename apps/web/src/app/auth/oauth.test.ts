// @vitest-environment node
// Google sign-in's two routes: GET /auth/google sends the browser to Auth with a PKCE verifier
// kept in this browser's cookie, and GET /auth/callback finishes only with that verifier
// (WEB-ACT-10). `next` is checked at both (WEB-ACT-09), and neither answer may be cached.
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COOKIE_NAME,
  cookieJar,
  fakeNetwork,
  givesASession,
  pinTheClock,
  refused,
  SUPABASE_URL,
  useSupabaseSettings,
  type CookieJar,
} from "../../../test/fake-supabase";
import { GET as apple } from "./apple/route";
import { GET as callback } from "./callback/route";
import { GET as google } from "./google/route";

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
  headers: vi.fn(async () => new Headers()),
}));

const SITE = "https://curio.example";
const VERIFIER = `${COOKIE_NAME}-code-verifier`;
/** This browser's PKCE verifier, "verifier-1", as @supabase/ssr stores it. */
const verifierCookie = {
  name: VERIFIER,
  value: `base64-${Buffer.from(JSON.stringify("verifier-1")).toString("base64url")}`,
};

function withCookies(initial: { name: string; value: string }[] = []) {
  const jar: CookieJar = cookieJar(initial);
  vi.mocked(cookies).mockResolvedValue(jar as never);
  return jar;
}

function expectNoStore(response: Response) {
  expect(response.headers.get("cache-control")).toBe("private, no-store");
}

beforeEach(() => {
  pinTheClock();
  useSupabaseSettings();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /auth/google", () => {
  it("WEB-ACT-10 sends the browser to Auth, keeping a PKCE verifier in this browser's cookie", async () => {
    const jar = withCookies();
    fakeNetwork();
    const response = await google(
      new NextRequest(`${SITE}/auth/google?next=%2Fplans`),
    );
    expect(response.status).toBe(303);
    expectNoStore(response);
    const target = new URL(response.headers.get("location")!);
    expect(target.origin + target.pathname).toBe(
      `${SUPABASE_URL}/auth/v1/authorize`,
    );
    expect(target.searchParams.get("provider")).toBe("google");
    expect(target.searchParams.get("code_challenge_method")).toBe("s256");
    expect(target.searchParams.get("redirect_to")).toBe(
      `${SITE}/auth/callback?next=%2Fplans`,
    );
    // PKCE verifiers are all it sets, so following a link here signs nobody in.
    const written = jar.written.map(({ name }) => name);
    expect(written).toContain(VERIFIER);
    expect(written.filter((name) => !name.endsWith("-code-verifier"))).toEqual(
      [],
    );
  });

  it.each(["//evil.example", "https://evil.example", "/\\evil.example"])(
    "WEB-ACT-09 next %s is dropped on the way to Google",
    async (next) => {
      withCookies();
      fakeNetwork();
      const response = await google(
        new NextRequest(`${SITE}/auth/google?next=${encodeURIComponent(next)}`),
      );
      const target = new URL(response.headers.get("location")!);
      expect(target.searchParams.get("redirect_to")).toBe(
        `${SITE}/auth/callback`,
      );
    },
  );
});

describe("GET /auth/google and /auth/apple when Auth can't be asked", () => {
  it("WEB-ACT-10 goes back to S02 with a message", async () => {
    withCookies();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const response = await google(new NextRequest(`${SITE}/auth/google`));
    const target = new URL(response.headers.get("location")!);
    expect(target.pathname + target.search).toBe("/sign-in?error=oauth");
    expectNoStore(response);
  });
});

// Sign in with Apple (FR-ACC-06) works only while APPLE_SIGN_IN is on (ADR-010).
describe("GET /auth/apple", () => {
  it("is not found while Apple sign-in is off", async () => {
    vi.stubEnv("APPLE_SIGN_IN", "off");
    const response = await apple(new NextRequest(`${SITE}/auth/apple`));
    expect(response.status).toBe(404);
  });

  it("sends the browser to Auth for Apple while it's on", async () => {
    vi.stubEnv("APPLE_SIGN_IN", "on");
    withCookies();
    fakeNetwork();
    const response = await apple(new NextRequest(`${SITE}/auth/apple`));
    const target = new URL(response.headers.get("location")!);
    expect(target.searchParams.get("provider")).toBe("apple");
  });
});

describe("GET /auth/callback", () => {
  /** The callback, with this browser's verifier unless told otherwise, and Auth answering as given. */
  async function finish(
    query: string,
    {
      verifier = true,
      token = refused as NonNullable<
        Parameters<typeof fakeNetwork>[0]
      >["token"],
    } = {},
  ) {
    const jar = withCookies(verifier ? [verifierCookie] : []);
    const network = fakeNetwork({ token });
    const response = await callback(
      new NextRequest(`${SITE}/auth/callback?${query}`),
    );
    expectNoStore(response);
    return {
      location: response.headers.get("location"),
      signedIn: jar.written.some(
        ({ name, value }) => name === COOKIE_NAME && value,
      ),
      network,
    };
  }

  it("WEB-ACT-10 this browser's code signs the person in and goes back to a path on Curio", async () => {
    const result = await finish("code=auth-code&next=%2Fplans", {
      token: await givesASession(),
    });
    expect(result.location).toBe(`${SITE}/plans`);
    expect(result.signedIn).toBe(true);
    expect(JSON.parse(result.network.calls.at(-1)!.body)).toMatchObject({
      auth_code: "auth-code",
      code_verifier: "verifier-1",
    });
  });

  it.each([
    [
      "an error from Google",
      "error=access_denied&error_description=denied",
      {},
    ],
    ["no code", "next=%2Fplans", {}],
    ["no verifier in this browser", "code=auth-code", { verifier: false }],
    ["a code Auth refuses", "code=auth-code", {}],
  ])(
    "WEB-ACT-10 %s is refused with a message on S02, signed out",
    async (_, query, options) => {
      const result = await finish(query, options);
      const target = new URL(result.location!);
      expect(target.pathname).toBe("/sign-in");
      expect(target.searchParams.get("error")).toBe("oauth");
      expect(result.signedIn).toBe(false);
    },
  );

  it("WEB-ACT-10 a refusal keeps a path on Curio to go back to after signing in", async () => {
    const result = await finish("error=access_denied&next=%2Fplans");
    expect(new URL(result.location!).searchParams.get("next")).toBe("/plans");
  });

  it.each(["//evil.example", "https://evil.example", "/\\evil.example"])(
    "WEB-ACT-09 next %s is ignored, and the person stays on Curio",
    async (next) => {
      const result = await finish(
        `code=auth-code&next=${encodeURIComponent(next)}`,
        { token: await givesASession() },
      );
      expect(result.location).toBe(`${SITE}/`);
    },
  );
});
