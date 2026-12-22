import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { countries, languageList } from "@/features/profile/names";
import { ProfileForm } from "@/features/profile/ProfileForm";
import { ProfilePage } from "@/features/profile/ProfilePage";
import { requireMyProfile } from "@/server/profile";
import { onboardingPath, safeNextPath, withNext } from "@/shared/navigation";
import { SignedInAs } from "../SignedInAs";

export const metadata: Metadata = { title: "About you" };

/**
 * S07, onboarding's first step (FR-ACC-03). It names the account before anything is saved.
 */
export default async function AboutYou({
  searchParams,
}: PageProps<"/onboarding">) {
  const next = safeNextPath((await searchParams).next);
  const profile = await requireMyProfile(onboardingPath(next));
  if (profile.onboarded) redirect(next ?? "/");
  return (
    <ProfilePage
      step={{ at: 1, of: 2 }}
      title="About you"
      subtitle="This is what other travellers see on your profile."
    >
      <SignedInAs />
      <ProfileForm
        profile={profile}
        countries={countries()}
        languages={languageList()}
        submitLabel="Continue"
        next={withNext("/onboarding/terms", next)}
      />
    </ProfilePage>
  );
}
