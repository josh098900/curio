import { redirect } from "next/navigation";
import { Discover } from "@/features/discover/Discover";
import { Landing } from "@/features/landing/Landing";
import { activitiesNear } from "@/server/activities";
import { placeOfConnection } from "@/server/connection";
import { myProfile } from "@/server/profile";
import { currentUser } from "@/server/session";
import { standingOf } from "@/server/verification";
import { readFilters, writeFilters } from "@/shared/filters";
import { onboardingPath, pathWithQuery, queryOf } from "@/shared/navigation";

/** The landing page (S01) for someone signed out, and Discover (S13) for someone signed in. */
export default async function Home({ searchParams }: PageProps<"/">) {
  const params = await searchParams;
  if (!(await currentUser()))
    return <Landing deleted={params.deleted === "1"} />;
  const profile = await myProfile();
  // Someone who hasn't finished onboarding does that first (S07, S08), then comes back.
  if (!profile?.onboarded) redirect(onboardingPath(pathWithQuery("/", params)));

  const [standing, start] = await Promise.all([
    standingOf(profile),
    searchNearConnection(writeFilters(readFilters(queryOf(params)))),
  ]);
  return (
    <Discover
      key={profile.id}
      viewerId={profile.id}
      standing={standing}
      start={start}
    />
  );
}

/** What's on near the person's internet connection, or null when that isn't known. */
async function searchNearConnection(filters: string) {
  const place = await placeOfConnection();
  if (!place) return null;
  const page = await activitiesNear(place.centre, filters);
  return { place, filters, page, searchedAt: Date.now() };
}
