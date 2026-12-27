"use client";

import {
  ACTIVITY_MESSAGES,
  AREA_LABEL,
  checkActivity,
  DESCRIPTION,
  ERROR_MESSAGES,
  GROUP_SIZE,
  messagesOf,
  TITLE,
  type ActivityField,
  type ActivityInput,
} from "@curio/contracts";
import dynamic from "next/dynamic";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import { Optional, TextArea, TextField } from "@/shared/ui/fields";
import { useToast } from "@/shared/ui/Toast";
import { createActivity } from "./actions";
import {
  EMPTY_DRAFT,
  toActivityInput,
  type ActivityDraft,
  type ChangeDraft,
} from "./activityDraft";
import styles from "./ActivityForm.module.css";
import { CategorySelect } from "./CategorySelect";
import { MeetingPointField } from "./MeetingPointField";
import { useDeviceTimeZone } from "./timeZones";
import { WhenFields } from "./WhenFields";

const MeetingPointPicker = dynamic(() => import("./MeetingPointPicker"), {
  ssr: false,
  loading: () => <p role="status">Opening the map…</p>,
});

/** The first control to fix. A group of controls can't take the focus, so its first control does. */
const FIRST_WRONG =
  "input[aria-invalid], textarea[aria-invalid], [aria-invalid] input, [data-invalid] button";

type FieldErrors = Partial<Record<ActivityField, string>>;

/** S24: a new activity, published once everything in it is right (FR-ACT-01). */
export function ActivityForm() {
  const router = useRouter();
  const showToast = useToast();
  const deviceTimeZone = useDeviceTimeZone();
  const form = useRef<HTMLFormElement>(null);
  // Made once for each activity, so publishing again after a lost answer can't make a second one.
  const [id, setId] = useState(() => crypto.randomUUID());
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  // The first try with no answer, as sent. It may have been published all the same.
  const unanswered = useRef<string | null>(null);
  const [choosingPoint, setChoosingPoint] = useState(false);
  const [publishing, startPublishing] = useTransition();

  const change: ChangeDraft = (part, value) => {
    const changed: ActivityDraft = { ...draft, [part]: value };
    setDraft(changed);
    // A mark goes once its field is right, which another field can make it: the end by the start,
    // and both by the meeting point's time zone. New marks wait until Publish is pressed.
    const wrong = errorsIn(toActivityInput(changed, { id, deviceTimeZone }));
    setErrors((marked) =>
      Object.fromEntries(
        Object.entries(wrong).filter(([field]) => field in marked),
      ),
    );
  };

  /** Marks the fields to fix, and takes the focus to the first of them. */
  function markErrors(found: FieldErrors) {
    // Rendered at once, so there's something to give the focus to.
    flushSync(() => setErrors(found));
    form.current?.querySelector<HTMLElement>(FIRST_WRONG)?.focus();
  }

  function clear() {
    setId(crypto.randomUUID());
    setDraft(EMPTY_DRAFT);
    setErrors({});
    setFailure(null);
    unanswered.current = null;
  }

  function publish(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    const input = toActivityInput(draft, { id, deviceTimeZone });
    const wrong = errorsIn(input);
    if (hasAny(wrong)) return markErrors(wrong);
    setErrors({});

    startPublishing(async () => {
      const sent = JSON.stringify(input);
      const result = await send(input);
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
      if (result.code === "INVALID_INPUT") return markErrors(result.fields);
      // Revoked since the page was read, which shows the way to verify in the form's place.
      if (result.code === "NOT_VERIFIED") return router.refresh();
      if (result.code === "UNAVAILABLE") unanswered.current ??= sent;
      setFailure(
        result.code === "RATE_LIMITED"
          ? ACTIVITY_MESSAGES.limit_reached
          : result.message,
      );
    });
  }

  return (
    <>
      <form ref={form} onSubmit={publish} noValidate className={styles.form}>
        <h1 className={styles.title}>Create activity</h1>
        {hasAny(errors) && (
          <Banner tone="error">{ERROR_MESSAGES.INVALID_INPUT}</Banner>
        )}
        {failure && <Banner tone="error">{failure}</Banner>}

        <section className={styles.group}>
          <h2>What</h2>
          <TextField
            label="Title"
            hint={`${TITLE.min}–${TITLE.max} characters`}
            value={draft.title}
            onChange={(event) => change("title", event.target.value)}
            error={errors.title}
          />
          <CategorySelect
            value={draft.category}
            onChange={(category) => change("category", category)}
            error={errors.category}
          />
          <TextArea
            label={
              <>
                Description
                <Optional />
              </>
            }
            hint={`Everyone sees this. Up to ${DESCRIPTION.max.toLocaleString("en-GB")} characters`}
            value={draft.description}
            onChange={(event) => change("description", event.target.value)}
            error={errors.description}
          />
        </section>

        <WhenFields
          draft={draft}
          deviceTimeZone={deviceTimeZone}
          startError={errors.starts_at ?? errors.timezone}
          endError={errors.ends_at}
          onChange={change}
        />

        <section className={styles.group}>
          <h2>Where</h2>
          <TextField
            label="General area"
            hint={`Everyone sees this, so name the area and not the exact place. ${AREA_LABEL.min}–${AREA_LABEL.max} characters`}
            value={draft.area}
            onChange={(event) => change("area", event.target.value)}
            error={errors.area_label}
          />
          <MeetingPointField
            meetingPoint={draft.meetingPoint}
            onOpen={() => setChoosingPoint(true)}
            error={errors.meeting_point ?? errors.meeting_note}
          />
        </section>

        <section className={styles.group}>
          <h2>How many</h2>
          <TextField
            label="Spaces"
            hint={`${GROUP_SIZE.min}–${GROUP_SIZE.max} people, not counting you`}
            type="number"
            inputMode="numeric"
            min={GROUP_SIZE.min}
            max={GROUP_SIZE.max}
            value={draft.spaces}
            onChange={(event) => change("spaces", event.target.value)}
            error={errors.max_participants}
          />
        </section>

        <div className={styles.actions}>
          <Button variant="text" onClick={clear}>
            Clear
          </Button>
          <Button type="submit" wide disabled={publishing}>
            {publishing ? "Publishing…" : "Publish"}
          </Button>
        </div>
      </form>
      {/* Beside the form, not in it: the picker's search is a form of its own. */}
      {choosingPoint && (
        <MeetingPointPicker
          current={draft.meetingPoint}
          onUse={(chosen) => change("meetingPoint", chosen)}
          onClose={() => setChoosingPoint(false)}
        />
      )}
    </>
  );
}

const hasAny = (errors: FieldErrors) => Object.keys(errors).length > 0;

function errorsIn(input: ActivityInput): FieldErrors {
  const verdict = checkActivity(input, new Date());
  return "value" in verdict ? {} : messagesOf(verdict.problems);
}

/** The server's answer, or a failure if the connection drops, so the form stays to try again. */
async function send(input: ActivityInput) {
  try {
    return await createActivity(input);
  } catch (error) {
    // Someone signed out is on their way to signing in.
    unstable_rethrow(error);
    return {
      ok: false,
      code: "UNAVAILABLE",
      message: ERROR_MESSAGES.UNAVAILABLE,
      fields: {},
    } as const;
  }
}
