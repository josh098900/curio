import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { countries, languageList } from "@/features/profile/names";
import { ProfileForm } from "@/features/profile/ProfileForm";
import { ProfilePage } from "@/features/profile/ProfilePage";
import { requireMyProfile } from "@/server/profile";

export const metadata: Metadata = { title: "Edit profile" };

/** S32 Edit profile: S07's fields and a bio (FR-ACC-03). */
export default async function EditProfile() {
  const profile = await requireMyProfile("/profile/edit");
  if (!profile.onboarded) redirect("/onboarding");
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
