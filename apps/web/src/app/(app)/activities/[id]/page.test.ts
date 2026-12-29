// @vitest-environment node
import { expect, it, vi } from "vitest";
import { ana } from "../../../../../test/my-profile";
import { activityDetails } from "@/server/activities";
import { requireOnboarded } from "@/server/profile";
import Page from "./page";

vi.mock("@/server/profile", () => ({ requireOnboarded: vi.fn() }));
vi.mock("@/server/activities", () => ({ activityDetails: vi.fn() }));
vi.mock("@/server/verification", () => ({ standingOf: vi.fn() }));

it("WEB-UI-25 is a page that isn't there, for an activity the person can't see", async () => {
  vi.mocked(requireOnboarded).mockResolvedValue(ana);
  vi.mocked(activityDetails).mockResolvedValue(null);
  const open = Page({
    params: Promise.resolve({ id: "a1" }),
    searchParams: Promise.resolve({}),
  });
  await expect(open).rejects.toMatchObject({
    digest: "NEXT_HTTP_ERROR_FALLBACK;404",
  });
});
