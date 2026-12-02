import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { countries, languageList } from "@/features/profile/names";
import { ProfileForm } from "@/features/profile/ProfileForm";
import { ProfilePage } from "@/features/profile/ProfilePage";
import { requireMyProfile } from "@/server/profile";
import { onboardingPath } from "@/shared/navigation";

export const metadata: Metadata = { title: "Edit profile" };

/** S32 Edit profile: S07's fields and a bio (FR-ACC-03). */
export default async function EditProfile() {
  const profile = await requireMyProfile("/profile/edit");
  // Someone who hasn't finished onboarding does that first, then comes back here.
  if (!profile.onboarded) redirect(onboardingPath("/profile/edit"));
  return (
    <ProfilePage back="/profile" title="Edit profile">
      <ProfileForm
        profile={profile}
        countries={countries()}
        languages={languageList()}
        withBio
        submitLabel="Save"
        next="/profile"
      />
    </ProfilePage>
  );
}
