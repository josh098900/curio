import type { MyProfile } from "@/server/profile";

/** Someone's own profile, onboarded and not yet verified, for the component tests. */
export const ana: MyProfile = {
  id: "c0000000-0000-4000-8000-000000000002",
  displayName: "Ana",
  bio: null,
  avatarPath: null,
  homeCountry: null,
  languages: [],
  verified: false,
  refused: false,
  suspended: false,
  ageBand: null,
  onboarded: true,
};
