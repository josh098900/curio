import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ActivityPage } from "@/features/discover/ActivityPage";
import { activityDetails } from "@/server/activities";
import { requireMyProfile } from "@/server/profile";
import { standingOf } from "@/server/verification";
import { onboardingPath } from "@/shared/navigation";

export const metadata: Metadata = { title: "Activity" };

/** An activity's page (S10), and for those going or hosting where to meet (S19). */
export default async function Activity({
  params,
}: PageProps<"/activities/[id]">) {
  const { id } = await params;
  const here = `/activities/${id}`;
  const profile = await requireMyProfile(here);
  // Someone who hasn't finished onboarding does that first, then comes back here.
  if (!profile.onboarded) redirect(onboardingPath(here));
  const [read, standing] = await Promise.all([
    activityDetails(id),
    standingOf(profile),
  ]);
  // The same for one that never was, and one the person can't see, such as where the host blocked them.
  if (!read) notFound();
  return <ActivityPage {...read} viewerId={profile.id} standing={standing} />;
}
