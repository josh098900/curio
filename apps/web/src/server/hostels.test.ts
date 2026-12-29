// @vitest-environment node
// The caller's newest hostel application, as S40 and S41 read it, against a fake Supabase.
import { cookies } from "next/headers";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cookieJar,
  fakeNetwork,
  pinTheClock,
  redirectTarget,
  signedIn,
  useSupabaseSettings,
} from "../../test/fake-supabase";
import { alfamaRest } from "../../test/hostels";
import { latestHostelApplication } from "./hostels";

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

async function read(rows: unknown[]) {
  const session = await signedIn();
  vi.mocked(cookies).mockResolvedValue(cookieJar([session.cookie]) as never);
  fakeNetwork({ keys: session.keys, rpc: () => Response.json(rows) });
  return latestHostelApplication("/profile/hostel");
}

it("WEB-UI-27 the newest application is the first my_hostel_applications gives", async () => {
  const older = { ...alfamaRest, name: "Older", status: "rejected" };
  expect(await read([alfamaRest, older])).toEqual(alfamaRest);
});

it("WEB-UI-27 someone who has never applied has none", async () => {
  expect(await read([])).toBeNull();
});

it("WEB-UI-27 someone signed out goes to sign in, then back to the page", async () => {
  vi.mocked(cookies).mockResolvedValue(cookieJar([]) as never);
  const sent = await latestHostelApplication("/profile/hostel").then(
    () => null,
    (error: unknown) => redirectTarget(error),
  );
  expect(sent).toBe("/sign-in?next=%2Fprofile%2Fhostel");
});
