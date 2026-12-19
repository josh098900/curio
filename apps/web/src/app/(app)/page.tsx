import { IconCirclePlus, IconCompass } from "@tabler/icons-react";
import { redirect } from "next/navigation";
import { Landing } from "@/features/landing/Landing";
import { myProfile } from "@/server/profile";
import { currentUser } from "@/server/session";
import { onboardingPath, pathWithQuery } from "@/shared/navigation";
import { SystemPage } from "@/shared/shell/SystemPage";
import { ButtonLink } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/StateMessage";

// Someone signed out sees the landing page (S01). Discover arrives in T29 and T30; until then,
// someone signed in sees the shell around Discover's empty state on a panel, whose words are true
// while no activities exist.
export default async function Home({ searchParams }: PageProps<"/">) {
  if (!(await currentUser()))
    return <Landing deleted={(await searchParams).deleted === "1"} />;
  // Someone who hasn't finished onboarding does that first (S07, S08), then comes back.
  if (!(await myProfile())?.onboarded)
    redirect(onboardingPath(pathWithQuery("/", await searchParams)));
  return (
    <SystemPage>
      <EmptyState
        icon={<IconCompass aria-hidden="true" />}
        title="Nothing on near you yet"
        action={
          <ButtonLink
            href="/create"
            icon={<IconCirclePlus aria-hidden="true" />}
          >
            Create one
          </ButtonLink>
        }
      />
    </SystemPage>
  );
}
