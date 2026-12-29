// @vitest-environment node
// Which of S40 and S41 someone gets (WEB-UI-27): the form until they've applied, then where the
// application stands, and the form again after a rejection.
import type { HostelApplication } from "@curio/contracts";
import { beforeEach, expect, it, vi } from "vitest";
import { redirectTarget } from "../../../../../test/fake-supabase";
import { alfamaRest } from "../../../../../test/hostels";
import { ana } from "../../../../../test/my-profile";
import { latestHostelApplication } from "@/server/hostels";
import { requireMyProfile } from "@/server/profile";
import RegisterHostel from "./apply/page";
import HostelApplicationPage from "./page";

vi.mock("@/server/hostels", () => ({ latestHostelApplication: vi.fn() }));
vi.mock("@/server/profile", () => ({ requireMyProfile: vi.fn() }));

beforeEach(() => {
  vi.mocked(requireMyProfile).mockResolvedValue({ ...ana, verified: true });
});

/** Where a page sends someone with this application, or null when it shows. */
async function sentFrom(
  page: () => Promise<unknown>,
  application: HostelApplication | null,
) {
  vi.mocked(latestHostelApplication).mockResolvedValue(application);
  return page().then(
    () => null,
    (error: unknown) => redirectTarget(error),
  );
}

it("WEB-UI-27 someone who has never applied gets the form", async () => {
  expect(await sentFrom(HostelApplicationPage, null)).toBe(
    "/profile/hostel/apply",
  );
  expect(await sentFrom(RegisterHostel, null)).toBeNull();
});

it.each([
  ["pending", "/profile/hostel"],
  ["approved", "/profile/hostel"],
  ["rejected", null],
] as const)(
  "WEB-UI-27 with an application that's %s, the form sends them to %s",
  async (status, sent) => {
    const application = { ...alfamaRest, status };
    expect(await sentFrom(HostelApplicationPage, application)).toBeNull();
    expect(await sentFrom(RegisterHostel, application)).toBe(sent);
  },
);

it("WEB-UI-27 someone not yet onboarded does that first, then comes back to the form", async () => {
  vi.mocked(requireMyProfile).mockResolvedValue({ ...ana, onboarded: false });
  expect(await sentFrom(RegisterHostel, null)).toBe(
    "/onboarding?next=%2Fprofile%2Fhostel%2Fapply",
  );
});
