import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ProfileCard } from "@/features/profile/ProfileCard";
import { requireMyProfile } from "@/server/profile";
import { onboardingPath } from "@/shared/navigation";

export const metadata: Metadata = { title: "Your profile" };

/** S30 Your profile (FR-ACC-03). */
export default async function YourProfile() {
  const profile = await requireMyProfile("/profile");
  // Someone who hasn't finished onboarding does that first, then comes back here.
  if (!profile.onboarded) redirect(onboardingPath("/profile"));
  return <ProfileCard profile={profile} />;
}
