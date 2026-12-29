import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ProfilePage } from "@/features/profile/ProfilePage";
import { VerifyIdCard } from "@/features/verification/VerifyIdCard";
import { requireMyProfile } from "@/server/profile";
import { myVerification } from "@/server/verification";
import { onboardingPath, safeNextPath, withNext } from "@/shared/navigation";
import { SignedInAs } from "../SignedInAs";

export const metadata: Metadata = { title: "Verify my ID" };

/** S18 Verify my ID. `next` is the page that asked for it. */
export default async function VerifyMyId({
  searchParams,
}: PageProps<"/verify">) {
  const next = safeNextPath((await searchParams).next);
  const here = withNext("/verify", next);
  const profile = await requireMyProfile(here);
  // Someone who hasn't finished onboarding does that first, then comes back here.
  if (!profile.onboarded) redirect(onboardingPath(here));
  return (
    <ProfilePage back={next ?? "/profile"}>
      <VerifyIdCard
        verification={await myVerification()}
        userId={profile.id}
        ageBand={profile.ageBand}
        suspended={profile.suspended}
        account={<SignedInAs />}
        next={next ?? "/"}
        publishableKey={process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ""}
        nonce={(await headers()).get("x-nonce") ?? undefined}
      />
    </ProfilePage>
  );
}
