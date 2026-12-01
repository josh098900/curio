import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signOut } from "@/features/auth/actions";
import { countries, languageList } from "@/features/profile/names";
import { ProfileForm } from "@/features/profile/ProfileForm";
import { ProfilePage } from "@/features/profile/ProfilePage";
import styles from "@/features/profile/ProfilePage.module.css";
import { requireMyProfile } from "@/server/profile";
import { signedInAddress } from "@/server/session";
import { onboardingPath, safeNextPath } from "@/shared/navigation";
import { SignOutButton } from "@/shared/shell/SignOutButton";

export const metadata: Metadata = { title: "About you" };

/**
 * S07, onboarding's first step (FR-ACC-03). It names the account before anything is saved, with a
 * way out: a forwarded sign-in link could have signed in someone else (T17's reviews).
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
      <p className={styles.signedIn}>
        <span>
          Signed in as <bdi>{await signedInAddress()}</bdi>.
        </span>
        <SignOutButton signOut={signOut} className={styles.signOut} />
      </p>
      <ProfileForm
        profile={profile}
        countries={countries()}
        languages={languageList()}
        submitLabel="Continue"
        next={
          next
            ? `/onboarding/terms?next=${encodeURIComponent(next)}`
            : "/onboarding/terms"
        }
      />
    </ProfilePage>
  );
}
