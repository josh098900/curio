// @vitest-environment node
// The caller's own ID check, as S18 reads it, against a fake Supabase.
import { cookies } from "next/headers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cookieJar,
  fakeNetwork,
  NOW,
  pinTheClock,
  redirectTarget,
  signedIn,
  useSupabaseSettings,
} from "../../test/fake-supabase";
import { myVerification } from "./verification";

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

const inMinutes = (minutes: number) =>
  new Date(NOW.getTime() + minutes * 60_000).toISOString();

async function read(row: Record<string, unknown>) {
  const session = await signedIn();
  vi.mocked(cookies).mockResolvedValue(cookieJar([session.cookie]) as never);
  const network = fakeNetwork({
    keys: session.keys,
    rpc: () => Response.json([row]),
  });
  return { answer: await myVerification(NOW), network };
}

describe("WEB-UI-17 myVerification()", () => {
  it("WEB-UI-17 is the caller's one row, with nothing to wait for while every try is left", async () => {
    const { answer, network } = await read({
      status: "unverified",
      checking: false,
      reason: null,
      tries_left: 3,
      next_try_at: null,
    });
    expect(answer).toEqual({
      status: "unverified",
      checking: false,
      reason: null,
      triesLeft: 3,
      nextTryInHours: null,
    });
    expect(network.backendCalls().map(({ path }) => path)).toEqual([
      "/rest/v1/rpc/my_verification",
    ]);
  });

  it.each([
    ["5 hours and a minute away, as 6 hours", 301, 6],
    ["exactly 6 hours away, as 6 hours", 360, 6],
    ["a minute away, as 1 hour", 1, 1],
    ["already due, as 1 hour", -1, 1],
  ])("WEB-UI-17 gives the next try %s", async (_, minutes, hours) => {
    const { answer } = await read({
      status: "requires_input",
      checking: false,
      reason: "document_expired",
      tries_left: 0,
      next_try_at: inMinutes(minutes),
    });
    expect(answer.nextTryInHours).toBe(hours);
  });

  it("WEB-UI-17 sends someone signed out to sign in, and asks nothing", async () => {
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    const network = fakeNetwork();
    const sent = await myVerification(NOW).then(
      () => null,
      (error: unknown) => redirectTarget(error),
    );
    expect(sent).toBe("/sign-in?next=%2Fverify");
    expect(network.backendCalls()).toEqual([]);
  });
});
