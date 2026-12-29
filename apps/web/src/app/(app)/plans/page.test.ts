// @vitest-environment node
// S28 sends someone who hasn't finished onboarding to S07 first, as Discover does.
import { expect, it, vi } from "vitest";
import { redirectTarget } from "../../../../test/fake-supabase";
import { ana } from "../../../../test/my-profile";
import { myPlans } from "@/server/activities";
import { requireMyProfile } from "@/server/profile";
import Page from "./page";

vi.mock("@/server/profile", () => ({ requireMyProfile: vi.fn() }));
vi.mock("@/server/activities", () => ({ myPlans: vi.fn() }));
vi.mock("@/server/verification", () => ({ standingOf: vi.fn() }));

it("WEB-UI-26 sends someone not yet onboarded to onboarding, then back to /plans", async () => {
  vi.mocked(requireMyProfile).mockResolvedValue({ ...ana, onboarded: false });
  const sent = await Page().then(
    () => null,
    (error: unknown) => redirectTarget(error),
  );
  expect(sent).toBe("/onboarding?next=%2Fplans");
  expect(requireMyProfile).toHaveBeenCalledWith("/plans");
  expect(myPlans).not.toHaveBeenCalled();
});
