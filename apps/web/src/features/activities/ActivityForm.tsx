"use client";

import {
  ACTIVITY_MESSAGES,
  checkActivity,
  type ActivityInput,
} from "@curio/contracts";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { answerOf } from "@/shared/answer";
import { Button } from "@/shared/ui/Button";
import { useToast } from "@/shared/ui/Toast";
import { createActivity } from "./actions";
import { EMPTY_DRAFT } from "./activityDraft";
import { ActivityFormLayout } from "./ActivityFormLayout";
import { useActivityForm } from "./useActivityForm";

/** S24: a new activity, published once everything in it is right (FR-ACT-01). */
export function ActivityForm() {
  const router = useRouter();
  const showToast = useToast();
  // Made once for each activity, so publishing again after a lost answer can't make a second one.
  const [id, setId] = useState(() => crypto.randomUUID());
  const activityForm = useActivityForm({
    id,
    initial: EMPTY_DRAFT,
    check: (input) => checkActivity(input, new Date()),
  });
  // The first try with no answer, as sent. It may have been published all the same.
  const unanswered = useRef<string | null>(null);
  const [publishing, startPublishing] = useTransition();

  function clear() {
    setId(crypto.randomUUID());
    activityForm.startAgain();
    unanswered.current = null;
  }

  const publish = (input: ActivityInput) =>
    startPublishing(async () => {
      const sent = JSON.stringify(input);
      const result = await answerOf(createActivity(input));
      if (result.ok) {
        const changedSince =
          unanswered.current !== null && unanswered.current !== sent;
        const changesLost = changedSince && result.data.madeEarlier;
        showToast({
          message: changesLost
            ? ACTIVITY_MESSAGES.published_without_changes
            : ACTIVITY_MESSAGES.published,
        });
        router.push("/");
        return;
      }
      if (result.code === "INVALID_INPUT")
        return activityForm.markErrors(result.fields);
      // Revoked since the page was read, which shows the way to verify in the form's place.
      if (result.code === "NOT_VERIFIED") return router.refresh();
      if (result.code === "UNAVAILABLE") unanswered.current ??= sent;
      activityForm.setFailure(
        result.code === "RATE_LIMITED"
          ? ACTIVITY_MESSAGES.limit_reached
          : result.message,
      );
    });

  return (
    <ActivityFormLayout
      title="Create activity"
      activityForm={activityForm}
      onSend={publish}
    >
      <Button variant="text" onClick={clear}>
        Clear
      </Button>
      <Button type="submit" wide disabled={publishing}>
        {publishing ? "Publishing…" : "Publish"}
      </Button>
    </ActivityFormLayout>
  );
}
