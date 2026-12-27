// @vitest-environment node
// S24 sends someone who hasn't finished onboarding to S07 first, as Discover does.
import { expect, it, vi } from "vitest";
import { redirectTarget } from "../../../../test/fake-supabase";
import type { MyProfile } from "@/server/profile";
import { requireMyProfile } from "@/server/profile";
import Page from "./page";

vi.mock("@/server/profile", () => ({ requireMyProfile: vi.fn() }));

it("WEB-UI-20 sends someone not yet onboarded to onboarding, then back to /create", async () => {
  vi.mocked(requireMyProfile).mockResolvedValue({
    onboarded: false,
  } as MyProfile);
  const sent = await Page().then(
    () => null,
    (error: unknown) => redirectTarget(error),
  );
  expect(sent).toBe("/onboarding?next=%2Fcreate");
  expect(requireMyProfile).toHaveBeenCalledWith("/create");
});
