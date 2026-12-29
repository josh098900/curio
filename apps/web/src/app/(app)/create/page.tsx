import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActivityForm } from "@/features/activities/ActivityForm";
import { VerifiedGuard } from "@/features/verification/VerifiedGuard";
import { requireMyProfile } from "@/server/profile";
import { standingOf } from "@/server/verification";
import { onboardingPath } from "@/shared/navigation";

export const metadata: Metadata = { title: "Create activity" };

/** S24 Create activity, for someone whose ID is checked (FR-ACT-01, FR-VER-05). */
export default async function CreateActivity() {
  const profile = await requireMyProfile("/create");
  // Someone who hasn't finished onboarding does that first, then comes back here.
  if (!profile.onboarded) redirect(onboardingPath("/create"));
  return (
    <VerifiedGuard
      standing={await standingOf(profile)}
      title="Verify your ID to host"
      next="/create"
    >
      <ActivityForm />
    </VerifiedGuard>
  );
}
