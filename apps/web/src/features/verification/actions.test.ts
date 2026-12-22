// @vitest-environment node
// What Start sends and gives back, and the token the live connection gets. every-action.test.ts
// checks their session and input handling.
import { cookies } from "next/headers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  claims,
  cookieJar,
  es256Token,
  fakeNetwork,
  NOW,
  pinTheClock,
  refreshedSession,
  sessionCookie,
  signedIn,
  signingKey,
  USER_ID,
  useSupabaseSettings,
} from "../../../test/fake-supabase";
import { liveToken, startVerification } from "./actions";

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

describe("WEB-UI-18 startVerification", () => {
  async function start(account: string) {
    const session = await signedIn();
    vi.mocked(cookies).mockResolvedValue(cookieJar([session.cookie]) as never);
    const network = fakeNetwork({
      keys: session.keys,
      edgeFunction: () =>
        Response.json({ clientSecret: "vs_1_secret_2", extra: "kept back" }),
    });
    return { result: await startVerification({ account }), network };
  }

  it("WEB-UI-18 starts a check as the web client, and gives the page its secret and nothing else", async () => {
    const { result, network } = await start(USER_ID);
    expect(result).toEqual({
      ok: true,
      data: { clientSecret: "vs_1_secret_2" },
    });
    const [call] = network.backendCalls();
    expect(call.path).toBe("/functions/v1/verification/start");
    expect(JSON.parse(call.body)).toEqual({ client: "web" });
  });

  it("WEB-UI-18 starts nothing when the page names someone else's account", async () => {
    const { result, network } = await start(crypto.randomUUID());
    expect(result).toEqual({ ok: true, data: { clientSecret: null } });
    expect(network.backendCalls()).toEqual([]);
  });
});

describe("WEB-ACT-16 the live connection's token", () => {
  it("WEB-ACT-16 is the session's access token and when it expires, and never the refresh token", async () => {
    const session = await signedIn();
    vi.mocked(cookies).mockResolvedValue(cookieJar([session.cookie]) as never);
    const network = fakeNetwork({ keys: session.keys });
    expect(await liveToken()).toEqual({
      ok: true,
      data: {
        token: session.accessToken,
        expiresAt: NOW.getTime() + 3600_000,
      },
    });
    expect(network.backendCalls()).toEqual([]);
  });

  it("WEB-ACT-16 is the new token once an expiring session has been refreshed", async () => {
    const key = await signingKey();
    const soon = Math.floor(NOW.getTime() / 1000) + 30;
    const old = await es256Token(key, claims({ exp: soon }));
    const fresh = await es256Token(key, claims());
    vi.mocked(cookies).mockResolvedValue(
      cookieJar([sessionCookie(old, { expiresAt: soon })]) as never,
    );
    fakeNetwork({
      keys: [key.jwk],
      token: () => Response.json(refreshedSession(fresh)),
    });
    const result = await liveToken();
    expect(result).toMatchObject({ ok: true, data: { token: fresh } });
    expect(JSON.stringify(result)).not.toContain("refresh-token");
  });
});
