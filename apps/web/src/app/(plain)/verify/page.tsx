import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ProfilePage } from "@/features/profile/ProfilePage";
import { VerifyIdCard } from "@/features/verification/VerifyIdCard";
import { requireMyProfile } from "@/server/profile";
import { myVerification } from "@/server/verification";
import { onboardingPath } from "@/shared/navigation";
import { SignedInAs } from "../SignedInAs";

export const metadata: Metadata = { title: "Verify my ID" };

/** S18 Verify my ID. */
export default async function VerifyMyId() {
  const profile = await requireMyProfile("/verify");
  // Someone who hasn't finished onboarding does that first, then comes back here.
  if (!profile.onboarded) redirect(onboardingPath("/verify"));
  return (
    <ProfilePage back="/profile">
      <VerifyIdCard
        verification={await myVerification()}
        userId={profile.id}
        ageBand={profile.ageBand}
        suspended={profile.suspended}
        account={<SignedInAs />}
        publishableKey={process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ""}
        nonce={(await headers()).get("x-nonce") ?? undefined}
      />
    </ProfilePage>
  );
}
