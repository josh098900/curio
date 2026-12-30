// @vitest-environment node
// Searching near a chosen place, and the next page of results; joining, leaving and cancelling.
// every-action.test.ts checks each action's session and its refusal of input it can't read at all.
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
import type { ServerAction } from "@/server/action";
import {
  cancelActivity,
  findActivities,
  joinActivity,
  leaveActivity,
} from "./actions";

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

async function call<Output>(action: ServerAction<Output>, input: unknown) {
  const session = await signedIn();
  vi.mocked(cookies).mockResolvedValue(cookieJar([session.cookie]) as never);
  const network = fakeNetwork({
    keys: session.keys,
    rpc: () => Response.json([sunsetWalk]),
  });
  return { result: await action(input), calls: network.backendCalls() };
}
const find = (input: unknown) => call(findActivities, input);

describe("WEB-ACT-17 findActivities()", () => {
  it("WEB-ACT-17 sends the place and the cursor in the request's body, never in its address", async () => {
    const after = { starts_at, id };
    const { result, calls } = await find({
      centre: PORTO,
      filters: "category=food&category=chilled&within=5&host=traveller",
      after,
    });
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
      radius_km: 5,
      filters: { categories: ["food", "chilled"], host_type: "traveller" },
      cursor: after,
    });
  });

  it.each([
    ["no place", { filters: "", after: null }, "centre"],
    [
      "a place off the globe",
      { centre: { lat: 91, lng: 0 }, filters: "", after: null },
      "centre",
    ],
    [
      "a cursor with no id",
      { centre: PORTO, filters: "", after: { starts_at } },
      "after",
    ],
    [
      "a cursor that isn't one",
      { centre: PORTO, filters: "", after: "next" },
      "after",
    ],
    [
      "a cursor whose id isn't one",
      { centre: PORTO, filters: "", after: { starts_at, id: "\0" } },
      "after",
    ],
    [
      "a cursor whose time isn't one",
      { centre: PORTO, filters: "", after: { starts_at: "\0", id } },
      "after",
    ],
    ["no filters", { centre: PORTO, after: null }, "filters"],
    [
      "a filter that isn't one",
      { centre: PORTO, filters: "category=naps", after: null },
      "filters",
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

describe("WEB-ACT-18 joinActivity() and leaveActivity()", () => {
  const actions = [
    ["join_activity", joinActivity],
    ["leave_activity", leaveActivity],
  ] as const;

  it.each(actions)(
    "WEB-ACT-18 makes one call to %s, with the activity's id",
    async (rpc, act) => {
      const { result, calls } = await call(act, { id });
      expect(result.ok).toBe(true);
      expect(calls).toHaveLength(1);
      expect(calls[0].path).toBe(`/rest/v1/rpc/${rpc}`);
      expect(JSON.parse(calls[0].body)).toEqual({ activity_id: id });
    },
  );

  it.each(actions)(
    "WEB-ACT-18 refuses anything that isn't an id before %s is called",
    async (_, act) => {
      for (const input of [undefined, {}, { id: 7 }, { id: "A1" }]) {
        const { result, calls } = await call(act, input);
        expect(result).toMatchObject({ ok: false, code: "INVALID_INPUT" });
        expect(calls).toEqual([]);
      }
    },
  );
});

describe("WEB-UI-34 cancelActivity()", () => {
  it("WEB-UI-34 sends the activity and the reason, trimmed", async () => {
    const reason = "  Heavy rain is forecast.\n";
    const { calls } = await call(cancelActivity, { id, reason });
    expect(calls.map(({ path }) => path)).toEqual([
      "/rest/v1/rpc/cancel_activity",
    ]);
    expect(JSON.parse(calls[0].body)).toEqual({
      activity_id: id,
      reason: "Heavy rain is forecast.",
    });
  });

  it.each([
    ["id", { id: "a1", reason: "" }],
    ["reason", { id, reason: "a".repeat(301) }],
  ])("WEB-UI-34 refuses a bad %s", async (field, input) => {
    const { result, calls } = await call(cancelActivity, input);
    expect(result).toMatchObject({
      code: "INVALID_INPUT",
      fields: { [field]: expect.any(String) },
    });
    expect(calls).toEqual([]);
  });
});
