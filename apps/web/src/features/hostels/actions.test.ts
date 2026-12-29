// @vitest-environment node
// Applying to register a hostel: the server's verdict, and what apply_hostel is sent.
// every-action.test.ts checks the action's session and input handling.
import { HOSTEL_MESSAGES } from "@curio/contracts";
import { cookies } from "next/headers";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cookieJar,
  fakeNetwork,
  pinTheClock,
  signedIn,
  useSupabaseSettings,
} from "../../../test/fake-supabase";
import { alfamaDetails, alfamaRest } from "../../../test/hostels";
import { applyHostel } from "./actions";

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

async function send(details: Record<string, unknown>) {
  const session = await signedIn();
  vi.mocked(cookies).mockResolvedValue(cookieJar([session.cookie]) as never);
  const network = fakeNetwork({
    keys: session.keys,
    rpc: () => Response.json({ ...alfamaRest, contact_email: "kept back" }),
  });
  return { result: await applyHostel(details), calls: network.backendCalls() };
}

it("WEB-UI-27 sends apply_hostel the details as stored, and nothing else it was given", async () => {
  const { result, calls } = await send({
    ...alfamaRest,
    name: "  Alfama Rest ",
    website: "",
  });
  expect(result).toEqual({ ok: true, data: undefined });
  expect(calls.map(({ path }) => path)).toEqual(["/rest/v1/rpc/apply_hostel"]);
  expect(JSON.parse(calls[0].body)).toEqual({
    details: { ...alfamaDetails, website: null },
  });
});

it("UT-VAL-19 refuses the fields the form would, before anything reaches the database", async () => {
  const { result, calls } = await send({ ...alfamaRest, name: "a", city: "" });
  expect(result).toMatchObject({
    ok: false,
    code: "INVALID_INPUT",
    fields: { name: HOSTEL_MESSAGES.name, city: HOSTEL_MESSAGES.city },
  });
  expect(calls).toEqual([]);
});
