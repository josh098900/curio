// @vitest-environment node
// currentUser(), which server components and data access functions use to check the user again,
// and requireUser(), the AuthGuard for pages only signed-in people may see.
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  claims,
  cookieJar,
  craftedSessionCookies,
  es256Token,
  fakeNetwork,
  hs256Token,
  pinTheClock,
  redirectTarget,
  sessionCookie,
  signedIn,
  unsignedToken,
  USER_ID,
  useSupabaseSettings,
} from "../../test/fake-supabase";
import { holdsForeignToken } from "@/shared/supabase-settings";
import { currentUser, requireUser } from "./session";

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
  headers: vi.fn(async () => new Headers()),
}));

beforeEach(() => {
  pinTheClock();
  useSupabaseSettings();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("currentUser()", () => {
  it("is the user, as a DTO holding their id only", async () => {
    const session = await signedIn();
    vi.mocked(cookies).mockResolvedValue(cookieJar([session.cookie]) as never);
    fakeNetwork({ keys: session.keys });
    expect(await currentUser()).toEqual({ id: USER_ID });
  });

  it("is null with no session, or one that isn't a signed-in user's", async () => {
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    fakeNetwork();
    expect(await currentUser()).toBeNull();

    const session = await signedIn();
    for (const odd of [
      claims({ role: "anon" }),
      claims({ sub: undefined }),
      claims({ is_anonymous: true }),
    ]) {
      vi.mocked(cookies).mockResolvedValue(
        cookieJar([sessionCookie(await es256Token(session.key, odd))]) as never,
      );
      fakeNetwork({ keys: session.keys });
      expect(await currentUser()).toBeNull();
    }
  });

  it("WEB-ACT-02 a token only Auth could check counts as signed out, without asking Auth", async () => {
    const hs256 = sessionCookie(await hs256Token(claims()));
    const noKeyId = sessionCookie(
      unsignedToken({ alg: "ES256", typ: "JWT" }, JSON.stringify(claims())),
    );
    // A long session is split into chunks, which are read too.
    const chunked = [
      { name: `${hs256.name}.1`, value: hs256.value.slice(40) },
      { name: `${hs256.name}.0`, value: hs256.value.slice(0, 40) },
    ];
    // Crafted so that a decoder looser than supabase-js's would read something else.
    const crafted = (await craftedSessionCookies(claims())).map((cookie) => [
      cookie,
    ]);
    for (const jar of [[hs256], [noKeyId], chunked, ...crafted]) {
      vi.mocked(cookies).mockResolvedValue(cookieJar(jar) as never);
      // Asked, this Auth would vouch for the token, which getClaims() would then trust.
      const network = fakeNetwork({
        user: () => Response.json({ id: USER_ID }),
      });
      expect(await currentUser()).toBeNull();
      expect(network.calls).toEqual([]);
    }
  });

  it("WEB-ACT-02 a valid session in chunks is read in order up to the first gap, as @supabase/ssr reads it", async () => {
    // A wrong reading, in the order the browser sent them or past the gap, makes text that isn't a
    // session, which counts as signed out: only reading it as the library does keeps the person in.
    const session = await signedIn();
    const { name, value } = session.cookie;
    const half = Math.ceil(value.length / 2);
    vi.mocked(cookies).mockResolvedValue(
      cookieJar([
        { name: `${name}.1`, value: value.slice(half) },
        { name: `${name}.3`, value: "eyJzdHJheSI6dHJ1ZX0" },
        { name: `${name}.0`, value: value.slice(0, half) },
      ]) as never,
    );
    fakeNetwork({ keys: session.keys });
    expect(await currentUser()).toEqual({ id: USER_ID });
  });

  it("WEB-ACT-02 reads the session cookie @supabase/ssr itself writes, so a change to its format can't go unnoticed", async () => {
    // The tests' other cookies are written by hand (test/fake-supabase.ts); this one comes from
    // the library, through setSession, as a sign-in leaves it.
    async function writtenByTheLibrary(accessToken: string) {
      const written: { name: string; value: string }[] = [];
      const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
        {
          cookies: {
            getAll: () => written,
            setAll: (cookies) => {
              for (const { name, value } of cookies) {
                const at = written.findIndex((one) => one.name === name);
                if (at >= 0) written.splice(at, 1);
                if (value) written.push({ name, value });
              }
            },
          },
        },
      );
      const { error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: "refresh-token-1",
      });
      expect(error).toBeNull();
      expect(written).not.toEqual([]);
      return written;
    }

    const session = await signedIn();
    fakeNetwork({
      keys: session.keys,
      user: () => Response.json({ id: USER_ID, aud: "authenticated" }),
    });
    const real = await writtenByTheLibrary(session.accessToken);
    expect(holdsForeignToken(real)).toBe(false);
    vi.mocked(cookies).mockResolvedValue(cookieJar(real) as never);
    expect(await currentUser()).toEqual({ id: USER_ID });

    const forged = await writtenByTheLibrary(await hs256Token(claims()));
    expect(holdsForeignToken(forged)).toBe(true);
  });

  it("WEB-ACT-02 another project's session cookie, beside a valid one, doesn't sign the person out", async () => {
    const session = await signedIn();
    const elsewhere = {
      name: "sb-zyxwvutsrqponmlkjihg-auth-token",
      value: sessionCookie(await hs256Token(claims())).value,
    };
    vi.mocked(cookies).mockResolvedValue(
      cookieJar([elsewhere, session.cookie]) as never,
    );
    fakeNetwork({ keys: session.keys });
    expect(await currentUser()).toEqual({ id: USER_ID });
  });

  it("WEB-ACT-02 on the local stack, the session cookie read is the one supabase-js names, sb-127-auth-token", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    const forged = sessionCookie(await hs256Token(claims()));
    vi.mocked(cookies).mockResolvedValue(
      cookieJar([{ name: "sb-127-auth-token", value: forged.value }]) as never,
    );
    const network = fakeNetwork();
    expect(await currentUser()).toBeNull();
    expect(network.calls).toEqual([]);
  });

  it("throws UNAVAILABLE when Auth can't be reached, rather than counting as signed out", async () => {
    const session = await signedIn();
    vi.mocked(cookies).mockResolvedValue(cookieJar([session.cookie]) as never);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    await expect(currentUser()).rejects.toThrow("UNAVAILABLE");
  });
});

describe("requireUser(), the AuthGuard", () => {
  async function whereTo(
    cookie: { name: string; value: string } | null,
    path: string,
  ) {
    vi.mocked(cookies).mockResolvedValue(
      cookieJar(cookie ? [cookie] : []) as never,
    );
    try {
      return { user: await requireUser(path) };
    } catch (error) {
      return { redirect: redirectTarget(error) };
    }
  }

  it("gives back the signed-in user", async () => {
    const session = await signedIn();
    fakeNetwork({ keys: session.keys });
    expect(await whereTo(session.cookie, "/plans")).toEqual({
      user: { id: USER_ID },
    });
  });

  it("sends someone with no session to sign in, to come back to where they were", async () => {
    fakeNetwork();
    expect(await whereTo(null, "/plans?tab=past")).toEqual({
      redirect: "/sign-in?next=%2Fplans%3Ftab%3Dpast",
    });
  });

  it("sends someone whose session stopped working to S56", async () => {
    const session = await signedIn();
    fakeNetwork({ keys: session.keys });
    const forged = sessionCookie(
      await es256Token((await signedIn()).key, claims(), session.key.jwk.kid),
    );
    expect(await whereTo(forged, "/plans")).toEqual({
      redirect: "/signed-out?next=%2Fplans",
    });
    expect(await whereTo({ name: forged.name, value: "" }, "/plans")).toEqual({
      redirect: "/signed-out?next=%2Fplans",
    });
  });

  it.each(["//evil.example", "/.//evil.example"])(
    "drops %s, which isn't a path on Curio itself",
    async (path) => {
      fakeNetwork();
      expect(await whereTo(null, path)).toEqual({ redirect: "/sign-in" });
    },
  );

  it("is UNAVAILABLE, not a redirect to sign in, when Auth can't be reached", async () => {
    const session = await signedIn();
    vi.mocked(cookies).mockResolvedValue(cookieJar([session.cookie]) as never);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    await expect(requireUser("/plans")).rejects.toThrow("UNAVAILABLE");
  });
});
