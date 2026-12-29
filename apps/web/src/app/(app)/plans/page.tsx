import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { YourPlans } from "@/features/plans/YourPlans";
import { myPlans } from "@/server/activities";
import { requireMyProfile } from "@/server/profile";
import { standingOf } from "@/server/verification";
import { onboardingPath } from "@/shared/navigation";

export const metadata: Metadata = { title: "Your plans" };

/** S28 Your plans (FR-ACT-07). */
export default async function Plans() {
  const profile = await requireMyProfile("/plans");
  // Someone who hasn't finished onboarding does that first, then comes back here.
  if (!profile.onboarded) redirect(onboardingPath("/plans"));
  const [read, standing] = await Promise.all([myPlans(), standingOf(profile)]);
  return <YourPlans {...read} standing={standing} />;
}
