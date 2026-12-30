import {
  AREA_LABEL,
  DESCRIPTION,
  ERROR_MESSAGES,
  GROUP_SIZE,
  TITLE,
  type ActivityInput,
} from "@curio/contracts";
import { useState, type ReactNode } from "react";
import { Banner } from "@/shared/ui/Banner";
import { Optional, TextArea, TextField } from "@/shared/ui/fields";
import { onDemand } from "@/shared/ui/on-demand";
import styles from "./ActivityForm.module.css";
import { CategorySelect } from "./CategorySelect";
import { MeetingPointField } from "./MeetingPointField";
import type { useActivityForm } from "./useActivityForm";
import { WhenFields } from "./WhenFields";

const MeetingPointPicker = onDemand(() => import("./MeetingPointPicker"), {
  opening: "Opening the map…",
  failure: "The map couldn't load.",
});

/** An activity's form, whether it's new (S24) or being changed (S26): its fields and what's wrong with them. */
export function ActivityFormLayout({
  title,
  about,
  going,
  activityForm,
  onSend,
  children,
}: {
  title: string;
  /** What to know before filling it in. */
  about?: string;
  /** How many people are going, for an activity that's already published. */
  going?: number;
  activityForm: ReturnType<typeof useActivityForm>;
  /** What to do with it, once everything in it is right. */
  onSend: (input: ActivityInput) => void;
  /** The form's buttons. */
  children: ReactNode;
}) {
  const { form, draft, errors, hasErrors, failure, change } = activityForm;
  const [choosingPoint, setChoosingPoint] = useState(false);

  return (
    <>
      <form
        ref={form}
        onSubmit={(event) => activityForm.submit(event, onSend)}
        noValidate
        className={styles.form}
      >
        <h1 className={styles.title}>{title}</h1>
        {about && <p>{about}</p>}
        {hasErrors && (
          <Banner tone="error">{ERROR_MESSAGES.INVALID_INPUT}</Banner>
        )}
        {failure && <Banner tone="error">{failure}</Banner>}

        <section className={styles.group}>
          <h2>What</h2>
          <TextField
            label="Title"
            hint={`${TITLE.min}–${TITLE.max} characters`}
            value={draft.title}
            onChange={(event) => change({ title: event.target.value })}
            error={errors.title}
          />
          <CategorySelect
            value={draft.category}
            onChange={(category) => change({ category })}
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
            onChange={(event) => change({ description: event.target.value })}
            error={errors.description}
          />
        </section>

        <WhenFields
          draft={draft}
          deviceTimeZone={activityForm.deviceTimeZone}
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
            onChange={(event) => change({ area: event.target.value })}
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
            hint={`${going === undefined ? "" : `${going} going now. `}${GROUP_SIZE.min}–${GROUP_SIZE.max} people, not counting you`}
            type="number"
            inputMode="numeric"
            min={GROUP_SIZE.min}
            max={GROUP_SIZE.max}
            value={draft.spaces}
            onChange={(event) => change({ spaces: event.target.value })}
            error={errors.max_participants}
          />
        </section>

        <div className={styles.actions}>{children}</div>
      </form>
      {/* Beside the form, not in it: the picker's search is a form of its own. */}
      {choosingPoint && (
        <MeetingPointPicker
          current={draft.meetingPoint}
          onUse={(meetingPoint) => change({ meetingPoint })}
          onClose={() => setChoosingPoint(false)}
        />
      )}
    </>
  );
}
