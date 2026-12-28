// @vitest-environment node
// The search behind Discover, as it's sent, against a fake Supabase.
import { cookies } from "next/headers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { manyWalks } from "../../test/activities";
import {
  cookieJar,
  fakeNetwork,
  pinTheClock,
  redirectTarget,
  signedIn,
  useSupabaseSettings,
} from "../../test/fake-supabase";
import { activitiesNear } from "./activities";

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
  headers: vi.fn(async () => new Headers()),
}));

const LISBON = { lat: 38.7223, lng: -9.1393 };

beforeEach(() => {
  pinTheClock();
  useSupabaseSettings();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function find(rows: unknown[], filters = "", centre = LISBON) {
  const session = await signedIn();
  vi.mocked(cookies).mockResolvedValue(cookieJar([session.cookie]) as never);
  const network = fakeNetwork({
    keys: session.keys,
    rpc: () => Response.json(rows),
  });
  return { page: await activitiesNear(centre, filters), network };
}

describe("WEB-ACT-17 activitiesNear()", () => {
  it("WEB-ACT-17 sends the place in the request's body, never in its address", async () => {
    const { network } = await find([]);
    const [search, ...others] = network.backendCalls();
    expect(others).toEqual([]);
    expect(search).toMatchObject({
      method: "POST",
      path: "/rest/v1/rpc/nearby_activities",
    });
    expect(JSON.parse(search.body)).toEqual({
      ...LISBON,
      radius_km: 25,
      filters: {
        date_from: null,
        date_to: null,
        categories: null,
        host_type: null,
      },
      cursor: null,
      page_size: 21,
    });
  });

  // An hour into the 11th in Auckland, while it's noon on the 10th in Lisbon.
  it.each([
    ["when=today", "2027-01-11", "2027-01-11"],
    ["when=tomorrow", "2027-01-12", "2027-01-12"],
    ["when=week", "2027-01-11", "2027-01-17"],
    ["from=2027-01-20", "2027-01-20", null],
    ["to=2027-01-20", null, "2027-01-20"],
  ])(
    "WEB-ACT-17 %s is by the calendar where the search is",
    async (filters, date_from, date_to) => {
      const auckland = { lat: -36.8485, lng: 174.7633 };
      const { network } = await find([], filters, auckland);
      const [{ body }] = network.backendCalls();
      expect(JSON.parse(body).filters).toMatchObject({ date_from, date_to });
    },
  );

  it.each([
    [20, 20, false],
    [21, 20, true],
  ])(
    "WEB-UI-21 of %i found, gives %i, and whether there are more: %s",
    async (found, given, more) => {
      const walks = manyWalks(found);
      const { page } = await find(walks);
      expect(page).toEqual({ activities: walks.slice(0, given), more });
    },
  );

  it("WEB-ACT-17 sends someone signed out to sign in, and searches for nothing", async () => {
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    const network = fakeNetwork();
    const sent = await activitiesNear(LISBON, "").then(
      () => null,
      (error: unknown) => redirectTarget(error),
    );
    expect(sent).toBe("/sign-in?next=%2F");
    expect(network.backendCalls()).toEqual([]);
  });
});
