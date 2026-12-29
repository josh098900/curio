"use client";

import {
  ACTIVITY_MESSAGES,
  checkActivityChanges,
  type ActivityInput,
} from "@curio/contracts";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { answerOf } from "@/shared/answer";
import { rememberChange } from "@/shared/changes";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { useToast } from "@/shared/ui/Toast";
import { updateActivity } from "./actions";
import { toActivityInput, type ActivityDraft } from "./activityDraft";
import { ActivityFormLayout } from "./ActivityFormLayout";
import { useActivityForm } from "./useActivityForm";

/** S26: an activity its host is changing, until it starts (FR-ACT-09). */
export function EditActivityForm({
  id,
  initial,
  going,
}: {
  id: string;
  /** What the activity says now. */
  initial: ActivityDraft;
  /** How many people are going. */
  going: number;
}) {
  const router = useRouter();
  const showToast = useToast();
  const [saving, startSaving] = useTransition();
  const itsPage = `/activities/${id}`;
  // The activity has a time zone of its own, so the device's never stands in for it.
  const original = toActivityInput(initial, { id, deviceTimeZone: null });
  const activityForm = useActivityForm({
    id,
    initial,
    check: (input) => checkActivityChanges(input, original, new Date(), going),
  });

  const save = (input: ActivityInput) =>
    startSaving(async () => {
      const result = await answerOf(updateActivity({ input, original }));
      if (result.ok) {
        rememberChange();
        showToast({ message: ACTIVITY_MESSAGES.changed });
        router.push(itsPage);
      } else if (result.code !== "INVALID_INPUT")
        activityForm.setFailure(result.message);
      else if ("max_participants" in result.fields)
        // There were enough as the form opened, or it wouldn't have been sent.
        activityForm.markErrors({
          max_participants: ACTIVITY_MESSAGES.more_have_joined,
        });
      else activityForm.markErrors(result.fields);
    });

  return (
    <ActivityFormLayout
      title="Edit activity"
      about="Everyone going will be told if the time or place changes."
      going={going}
      activityForm={activityForm}
      onSend={save}
    >
      <ButtonLink variant="text" href={itsPage}>
        Back
      </ButtonLink>
      <Button type="submit" wide disabled={saving}>
        {saving ? "Saving…" : "Save changes"}
      </Button>
    </ActivityFormLayout>
  );
}
