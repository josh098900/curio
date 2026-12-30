// @vitest-environment node
// Publishing an activity: the server's verdicts, which match the form's (UT-VAL-18), and what
// create_activity is sent. Then what update_activity is sent of a form that's been changed (WEB-UI-33).
// every-action.test.ts checks each action's session and input handling.
import {
  ACTIVITY_MESSAGES,
  FIELD_RULE_MESSAGES,
  type ActivityInput,
} from "@curio/contracts";
import { cookies } from "next/headers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTIVITY_CASES, readyDraft } from "../../../test/activity-cases";
import {
  cookieJar,
  fakeNetwork,
  NOW,
  pinTheClock,
  signedIn,
  useSupabaseSettings,
} from "../../../test/fake-supabase";
import { createActivity, updateActivity } from "./actions";
import { toActivityInput, type ActivityDraft } from "./activityDraft";

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
  headers: vi.fn(async () => new Headers()),
}));

const ID = "7b0f3a52-6f0e-4c53-9a43-0c0f5b7a1e11";

beforeEach(() => {
  pinTheClock();
  useSupabaseSettings();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function publish(draft: ActivityDraft, now = NOW, createdAt = now) {
  vi.setSystemTime(now);
  const session = await signedIn(now);
  vi.mocked(cookies).mockResolvedValue(cookieJar([session.cookie]) as never);
  const network = fakeNetwork({
    keys: session.keys,
    rpc: () =>
      Response.json({
        id: ID,
        host_id: "kept back",
        created_at: createdAt.toISOString(),
      }),
  });
  const result = await createActivity(
    toActivityInput(draft, { id: ID, deviceTimeZone: "Europe/London" }),
  );
  return { result, calls: network.backendCalls() };
}

describe("UT-VAL-18 the server's verdict on a new activity", () => {
  it.each(ACTIVITY_CASES)(
    "UT-VAL-18 $name",
    async ({ changes, refused, now }) => {
      const { result, calls } = await publish(
        { ...readyDraft, ...changes },
        now,
      );
      expect(result.ok ? [] : Object.keys(result.fields)).toEqual(refused);
      // A refusal never reaches the database.
      expect(calls).toHaveLength(refused.length ? 0 : 1);
    },
  );
});

describe("WEB-UI-20 createActivity()", () => {
  it("WEB-UI-20 sends create_activity the details, the exact point and the note, and gives back only the id and whether it's new", async () => {
    const { result, calls } = await publish(readyDraft);
    expect(result).toEqual({ ok: true, data: { id: ID, madeEarlier: false } });
    expect(calls.map(({ path }) => path)).toEqual([
      "/rest/v1/rpc/create_activity",
    ]);
    expect(JSON.parse(calls[0].body)).toEqual({
      id: ID,
      details: {
        title: "Sunrise run along the river",
        description: null,
        category: "outdoors",
        timezone: "Europe/Lisbon",
        starts_at: "2027-01-10T19:30:00+00:00",
        ends_at: "2027-01-10T21:00:00+00:00",
        area_label: "Cais do Sodré, Lisbon",
        max_participants: 8,
      },
      meeting_point: { lat: 38.7056, lng: -9.1447 },
      meeting_note: "By the kiosk",
      hostel_id: null,
    });
  });

  it("WEB-UI-20 says when an earlier try had already made the activity", async () => {
    const tenSecondsAgo = new Date(NOW.getTime() - 10_000);
    const { result } = await publish(readyDraft, NOW, tenSecondsAgo);
    expect(result).toMatchObject({ ok: true, data: { madeEarlier: true } });
  });

  it("WEB-UI-20 says what's wrong with a start only the server's clock refuses", async () => {
    const { result } = await publish(readyDraft, new Date("2027-01-10T19:20Z"));
    expect(result).toMatchObject({
      code: "INVALID_INPUT",
      fields: { starts_at: ACTIVITY_MESSAGES.too_soon },
    });
  });
});

describe("WEB-UI-33 updateActivity()", () => {
  const original = toActivityInput(readyDraft, {
    id: ID,
    deviceTimeZone: null,
  });

  async function save(changes: Partial<ActivityInput>) {
    const session = await signedIn();
    vi.mocked(cookies).mockResolvedValue(cookieJar([session.cookie]) as never);
    const network = fakeNetwork({
      keys: session.keys,
      rpc: () => new Response(null, { status: 204 }),
    });
    const input = { ...original, ...changes };
    const result = await updateActivity({ input, original });
    return { result, calls: network.backendCalls() };
  }

  it.each<[string, Partial<ActivityInput>, object]>([
    ["nothing", {}, {}],
    ["one field", { title: "Moonrise run" }, { title: "Moonrise run" }],
    [
      "the pin",
      { meeting_point: { lat: 38.7057, lng: -9.1447 } },
      { meeting_point: { lat: 38.7057, lng: -9.1447 } },
    ],
  ])(
    "WEB-UI-33 with %s changed, sends update_activity only that",
    async (_, given, changes) => {
      const { result, calls } = await save(given);
      expect(result).toMatchObject({ ok: true });
      expect(calls.map(({ path }) => path)).toEqual([
        "/rest/v1/rpc/update_activity",
      ]);
      expect(JSON.parse(calls[0].body)).toEqual({ activity_id: ID, changes });
    },
  );

  it("WEB-UI-33 refuses what the form would, before anything reaches the database", async () => {
    const { result, calls } = await save({ title: "Go" });
    expect(result).toMatchObject({
      code: "INVALID_INPUT",
      fields: { title: FIELD_RULE_MESSAGES.too_short },
    });
    expect(calls).toEqual([]);
  });
});
