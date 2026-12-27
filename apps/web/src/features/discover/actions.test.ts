// @vitest-environment node
// Searching near a chosen place, and the next page of results. every-action.test.ts checks the
// action's session and its refusal of input it can't read at all.
import { cookies } from "next/headers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sunsetWalk } from "../../../test/activities";
import {
  cookieJar,
  fakeNetwork,
  pinTheClock,
  signedIn,
  useSupabaseSettings,
} from "../../../test/fake-supabase";
import { findActivities } from "./actions";

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
  headers: vi.fn(async () => new Headers()),
}));

const PORTO = { lat: 41.1579, lng: -8.6291 };
const { id, starts_at } = sunsetWalk;

beforeEach(() => {
  pinTheClock();
  useSupabaseSettings();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function find(input: unknown) {
  const session = await signedIn();
  vi.mocked(cookies).mockResolvedValue(cookieJar([session.cookie]) as never);
  const network = fakeNetwork({
    keys: session.keys,
    rpc: () => Response.json([sunsetWalk]),
  });
  return { result: await findActivities(input), calls: network.backendCalls() };
}

describe("WEB-ACT-17 findActivities()", () => {
  it("WEB-ACT-17 sends the place and the cursor in the request's body, never in its address", async () => {
    const after = { starts_at, id };
    const { result, calls } = await find({ centre: PORTO, after });
    expect(result).toEqual({
      ok: true,
      data: { activities: [sunsetWalk], more: false },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      method: "POST",
      path: "/rest/v1/rpc/nearby_activities",
    });
    expect(JSON.parse(calls[0].body)).toMatchObject({
      ...PORTO,
      cursor: after,
    });
  });

  it.each([
    ["no place", { after: null }, "centre"],
    [
      "a place off the globe",
      { centre: { lat: 91, lng: 0 }, after: null },
      "centre",
    ],
    ["a cursor with no id", { centre: PORTO, after: { starts_at } }, "after"],
    ["a cursor that isn't one", { centre: PORTO, after: "next" }, "after"],
    [
      "a cursor whose id isn't one",
      { centre: PORTO, after: { starts_at, id: "\0" } },
      "after",
    ],
    [
      "a cursor whose time isn't one",
      { centre: PORTO, after: { starts_at: "\0", id } },
      "after",
    ],
  ])("WEB-ACT-17 refuses %s before it's sent", async (_, input, field) => {
    const { result, calls } = await find(input);
    expect(result).toMatchObject({
      code: "INVALID_INPUT",
      fields: { [field]: expect.any(String) },
    });
    expect(calls).toEqual([]);
  });
});
