import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ProfileCard } from "@/features/profile/ProfileCard";
import { requireMyProfile } from "@/server/profile";

export const metadata: Metadata = { title: "Your profile" };

/** S30 Your profile (FR-ACC-03). */
export default async function YourProfile() {
  const profile = await requireMyProfile("/profile");
  if (!profile.onboarded) redirect("/onboarding");
  return <ProfileCard profile={profile} />;
}
