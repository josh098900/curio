// @vitest-environment node
// S30 Your profile sends someone who hasn't finished onboarding to S07, keeping /profile as where to come
// back to (T18's follow-ups), as Discover does.
import { describe, expect, it, vi } from "vitest";
import { redirectTarget } from "../../../../test/fake-supabase";
import type { MyProfile } from "@/server/profile";
import { requireMyProfile } from "@/server/profile";
import Page from "./page";

vi.mock("@/server/profile", () => ({ requireMyProfile: vi.fn() }));

describe("S30 Your profile", () => {
  it("sends someone not yet onboarded to onboarding, then back to /profile", async () => {
    // The page reads nothing else before it redirects.
    vi.mocked(requireMyProfile).mockResolvedValue({
      onboarded: false,
    } as MyProfile);
    const sent = await Page().then(
      () => null,
      (error: unknown) => redirectTarget(error),
    );
    expect(sent).toBe("/onboarding?next=%2Fprofile");
    expect(requireMyProfile).toHaveBeenCalledWith("/profile");
  });
});
