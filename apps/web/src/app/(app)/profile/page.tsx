import type { Metadata } from "next";
import { ProfileCard } from "@/features/profile/ProfileCard";
import { requireOnboarded } from "@/server/profile";

export const metadata: Metadata = { title: "Your profile" };

/** S30 Your profile (FR-ACC-03). */
export default async function YourProfile() {
  const profile = await requireOnboarded("/profile");
  return <ProfileCard profile={profile} />;
}
