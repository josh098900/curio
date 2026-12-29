import { PinField } from "@/shared/places/PinField";
import type { MeetingPoint } from "./activityDraft";
import styles from "./ActivityForm.module.css";

/** The meeting point chosen so far and its note, with the way to set or change them. */
export function MeetingPointField({
  meetingPoint,
  onOpen,
  error,
}: {
  meetingPoint: MeetingPoint | null;
  onOpen: () => void;
  error?: string;
}) {
  return (
    <PinField
      label="Meeting point"
      hint="Only people who join will see this."
      isSet={meetingPoint !== null}
      onOpen={onOpen}
      error={error}
    >
      {meetingPoint?.note && (
        <p dir="auto" className={styles.note}>
          {meetingPoint.note}
        </p>
      )}
    </PinField>
  );
}
