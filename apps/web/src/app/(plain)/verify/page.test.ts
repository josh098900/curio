// @vitest-environment node
// S18 sends someone who hasn't finished onboarding to S07 first, as Your profile does: no check of
// a document or a face starts before the terms are accepted.
import { expect, it, vi } from "vitest";
import { redirectTarget } from "../../../../test/fake-supabase";
import type { MyProfile } from "@/server/profile";
import { requireMyProfile } from "@/server/profile";
import { myVerification } from "@/server/verification";
import Page from "./page";

vi.mock("@/server/profile", () => ({ requireMyProfile: vi.fn() }));
vi.mock("@/server/verification", () => ({ myVerification: vi.fn() }));

it("WEB-UI-17 sends someone not yet onboarded to onboarding, then back to /verify, and where it was asked for", async () => {
  vi.mocked(requireMyProfile).mockResolvedValue({
    onboarded: false,
  } as MyProfile);
  const searchParams = Promise.resolve({ next: "/create" });
  const sent = await Page({ params: Promise.resolve({}), searchParams }).then(
    () => null,
    (error: unknown) => redirectTarget(error),
  );
  expect(sent).toBe("/onboarding?next=%2Fverify%3Fnext%3D%252Fcreate");
  expect(requireMyProfile).toHaveBeenCalledWith("/verify?next=%2Fcreate");
  expect(myVerification).not.toHaveBeenCalled();
});
