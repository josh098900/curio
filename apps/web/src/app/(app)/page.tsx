import { Discover } from "@/features/discover/Discover";
import { Landing } from "@/features/landing/Landing";
import { activitiesNear } from "@/server/activities";
import { placeOfConnection } from "@/server/connection";
import { requireOnboarded } from "@/server/profile";
import { currentUser } from "@/server/session";
import { standingOf } from "@/server/verification";
import { readFilters, writeFilters } from "@/shared/filters";
import { pathWithQuery, queryOf } from "@/shared/navigation";

/** The landing page (S01) for someone signed out, and Discover (S13) for someone signed in. */
export default async function Home({ searchParams }: PageProps<"/">) {
  const params = await searchParams;
  if (!(await currentUser()))
    return <Landing deleted={params.deleted === "1"} />;
  const profile = await requireOnboarded(pathWithQuery("/", params));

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
