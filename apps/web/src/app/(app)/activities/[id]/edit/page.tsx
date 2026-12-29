import { IconCalendarOff } from "@tabler/icons-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { draftOf } from "@/features/activities/draftOf";
import { EditActivityForm } from "@/features/activities/EditActivityForm";
import { activityDetails } from "@/server/activities";
import { requireOnboarded } from "@/server/profile";
import { isUpcoming, statusAt } from "@/shared/status";
import { ButtonLink } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/StateMessage";

export const metadata: Metadata = { title: "Edit activity" };

/** S26 Edit activity, for its host until it starts (FR-ACT-09). */
export default async function EditActivity({
  params,
}: PageProps<"/activities/[id]/edit">) {
  const { id } = await params;
  const profile = await requireOnboarded(`/activities/${id}/edit`);
  const read = await activityDetails(id);
  // To anyone but its host there's no such page, whether or not they can see the activity.
  if (read?.activity.host_id !== profile.id) notFound();
  const { activity, readAt } = read;
  if (!isUpcoming(statusAt(activity, readAt)))
    return (
      <EmptyState
        icon={<IconCalendarOff aria-hidden="true" />}
        tone="quiet"
        title="This can't be changed now"
        action={
          <ButtonLink href={`/activities/${id}`}>
            Back to the activity
          </ButtonLink>
        }
      >
        An activity can be changed until it starts or is cancelled.
      </EmptyState>
    );
  return (
    <EditActivityForm
      id={id}
      initial={draftOf(activity)}
      going={activity.joined_count}
    />
  );
}
