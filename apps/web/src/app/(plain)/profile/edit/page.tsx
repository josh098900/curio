import type { Metadata } from "next";
import { countries, languageList } from "@/shared/names";
import { ProfileForm } from "@/features/profile/ProfileForm";
import { ProfilePage } from "@/features/profile/ProfilePage";
import { requireOnboarded } from "@/server/profile";

export const metadata: Metadata = { title: "Edit profile" };

/** S32 Edit profile: S07's fields and a bio (FR-ACC-03). */
export default async function EditProfile() {
  const profile = await requireOnboarded("/profile/edit");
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
