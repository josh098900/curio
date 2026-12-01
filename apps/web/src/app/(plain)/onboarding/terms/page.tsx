import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DeclarationsForm } from "@/features/profile/DeclarationsForm";
import { ProfilePage } from "@/features/profile/ProfilePage";
import { requireMyProfile } from "@/server/profile";
import { onboardingPath, safeNextPath } from "@/shared/navigation";

export const metadata: Metadata = { title: "Two things before you start" };

/** S08, onboarding's second step (FR-ACC-05): it needs S07's name first. */
export default async function Declarations({
  searchParams,
}: PageProps<"/onboarding/terms">) {
  const next = safeNextPath((await searchParams).next);
  const profile = await requireMyProfile(onboardingPath(next));
  if (profile.onboarded) redirect(next ?? "/");
  if (!profile.displayName) redirect(onboardingPath(next));
  return (
    <ProfilePage
      back={onboardingPath(next)}
      step={{ at: 2, of: 2 }}
      title="Two things before you start"
      subtitle="Both are needed to use Curio."
    >
      <DeclarationsForm displayName={profile.displayName} next={next} />
    </ProfilePage>
  );
}
