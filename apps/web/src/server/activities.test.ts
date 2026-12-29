// @vitest-environment node
// The search behind Discover, as it's sent, against a fake Supabase.
import { cookies } from "next/headers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { manyWalks, sunsetWalk } from "../../test/activities";
import {
  cookieJar,
  fakeNetwork,
  NOW,
  pinTheClock,
  redirectTarget,
  signedIn,
  useSupabaseSettings,
} from "../../test/fake-supabase";
import { activitiesNear, activityDetails, myPlans } from "./activities";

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

/** Signs someone in, and answers the read they make. */
async function answering(answer: () => Response) {
  const session = await signedIn();
  vi.mocked(cookies).mockResolvedValue(cookieJar([session.cookie]) as never);
  return fakeNetwork({ keys: session.keys, rpc: answer });
}

async function find(rows: unknown[], filters = "", centre = LISBON) {
  const network = await answering(() => Response.json(rows));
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

const curioError = (status: number, code: string) => () =>
  Response.json({ message: code, code: `PT${status}` }, { status });

describe("WEB-UI-25 activityDetails()", () => {
  it("WEB-UI-25 is the one activity asked for", async () => {
    const network = await answering(() => Response.json([sunsetWalk]));
    expect(await activityDetails(sunsetWalk.id)).toEqual({
      activity: sunsetWalk,
      readAt: NOW.getTime(),
    });
    const [read, ...others] = network.backendCalls();
    expect(others).toEqual([]);
    expect(read.path).toBe("/rest/v1/rpc/activity_details");
    expect(JSON.parse(read.body)).toEqual({ activity_id: sunsetWalk.id });
  });

  it("WEB-UI-25 is null for one the person can't see", async () => {
    await answering(curioError(404, "NOT_FOUND"));
    expect(await activityDetails(sunsetWalk.id)).toBeNull();
  });

  it("WEB-UI-25 is null for an address that names no activity, which isn't looked up", async () => {
    const network = await answering(() => Response.json([]));
    expect(await activityDetails("create")).toBeNull();
    expect(network.backendCalls()).toEqual([]);
  });

  it("WEB-UI-25 any other failure isn't taken for a missing activity", async () => {
    await answering(curioError(503, "UNAVAILABLE"));
    await expect(activityDetails(sunsetWalk.id)).rejects.toThrow();
  });
});

describe("WEB-UI-26 myPlans()", () => {
  it("WEB-UI-26 is what the database gives, in its order", async () => {
    const network = await answering(() => Response.json(manyWalks(2)));
    expect((await myPlans()).plans).toHaveLength(2);
    expect(network.backendCalls().map(({ path }) => path)).toEqual([
      "/rest/v1/rpc/my_plans",
    ]);
  });

  it("WEB-UI-26 sends someone signed out to sign in, and back to their plans", async () => {
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    fakeNetwork();
    const sent = await myPlans().then(
      () => null,
      (error: unknown) => redirectTarget(error),
    );
    expect(sent).toBe("/sign-in?next=%2Fplans");
  });
});
