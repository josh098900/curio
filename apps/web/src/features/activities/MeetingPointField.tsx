import { IconMapPin } from "@tabler/icons-react";
import { useId } from "react";
import { Button } from "@/shared/ui/Button";
import { useDescribed } from "@/shared/ui/fields";
import type { MeetingPoint } from "./activityDraft";
import styles from "./ActivityForm.module.css";

/** The meeting point chosen so far, with the way to set or change it. */
export function MeetingPointField({
  meetingPoint,
  onOpen,
  error,
}: {
  meetingPoint: MeetingPoint | null;
  onOpen: () => void;
  error?: string;
}) {
  const labelId = useId();
  const { control, messages } = useDescribed({
    hint: "Only people who join will see this.",
    error,
  });
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      aria-describedby={control["aria-describedby"]}
      data-invalid={error ? true : undefined}
      className={styles.field}
    >
      <p id={labelId} className={styles.label}>
        Meeting point
      </p>
      <p>{meetingPoint ? "Set on the map" : "No meeting point yet"}</p>
      {meetingPoint?.note && (
        <p dir="auto" className={styles.note}>
          {meetingPoint.note}
        </p>
      )}
      <Button
        variant="secondary"
        icon={<IconMapPin aria-hidden="true" />}
        onClick={onOpen}
      >
        {meetingPoint ? "Change meeting point" : "Set meeting point"}
      </Button>
      {messages}
    </div>
  );
}
