// @vitest-environment node
// An activity's page, before it shows anything: who it sends elsewhere, and what it says isn't there.
import { beforeEach, expect, it, vi } from "vitest";
import { redirectTarget } from "../../../../../test/fake-supabase";
import { ana } from "../../../../../test/my-profile";
import { activityDetails } from "@/server/activities";
import { requireMyProfile } from "@/server/profile";
import Page from "./page";

vi.mock("@/server/profile", () => ({ requireMyProfile: vi.fn() }));
vi.mock("@/server/activities", () => ({ activityDetails: vi.fn() }));
vi.mock("@/server/verification", () => ({ standingOf: vi.fn() }));

const open = () =>
  Page({
    params: Promise.resolve({ id: "a1" }),
    searchParams: Promise.resolve({}),
  });

beforeEach(() => vi.resetAllMocks());

it("WEB-UI-25 sends someone not yet onboarded to onboarding, then back to the activity", async () => {
  vi.mocked(requireMyProfile).mockResolvedValue({ ...ana, onboarded: false });
  const sent = await open().then(
    () => null,
    (error: unknown) => redirectTarget(error),
  );
  expect(sent).toBe("/onboarding?next=%2Factivities%2Fa1");
  expect(requireMyProfile).toHaveBeenCalledWith("/activities/a1");
  expect(activityDetails).not.toHaveBeenCalled();
});

it("WEB-UI-25 is a page that isn't there, for an activity the person can't see", async () => {
  vi.mocked(requireMyProfile).mockResolvedValue(ana);
  vi.mocked(activityDetails).mockResolvedValue(null);
  await expect(open()).rejects.toMatchObject({
    digest: "NEXT_HTTP_ERROR_FALLBACK;404",
  });
});
