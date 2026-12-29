import { useId, useState } from "react";
import { Button } from "@/shared/ui/Button";
import { ActivityCard } from "./ActivityCard";
import { JoinButton } from "./JoinButton";
import styles from "./MapPinSheet.module.css";
import type { ViewProps } from "./view";

/** S12: what's at the pin pressed on a phone, one activity at a time. */
export function MapPinSheet({
  activities,
  viewerId,
  standing,
  now,
  onChange,
  onClose,
}: Pick<
  ViewProps,
  "activities" | "viewerId" | "standing" | "now" | "onChange"
> & {
  onClose: () => void;
}) {
  const titleId = useId();
  const [shownId, setShownId] = useState(activities[0].id);
  // The one shown leaves when it starts, and the first takes its place.
  const position = Math.max(
    0,
    activities.findIndex(({ id }) => id === shownId),
  );
  const shown = activities[position];
  const count = activities.length;
  const step = (by: number) =>
    setShownId(activities[(position + by + count) % count].id);

  return (
    <section
      aria-labelledby={titleId}
      className={styles.sheet}
      onKeyDown={({ key }) => key === "Escape" && onClose()}
    >
      <div className={styles.head}>
        <h2 id={titleId}>
          {count === 1 ? "1 activity here" : `${position + 1} of ${count} here`}
        </h2>
        {count > 1 && (
          <>
            <Button variant="text" onClick={() => step(-1)}>
              Previous
            </Button>
            <Button variant="text" onClick={() => step(1)}>
              Next
            </Button>
          </>
        )}
        <Button variant="text" onClick={onClose}>
          Close
        </Button>
      </div>
      <p role="status" dir="auto" className="visually-hidden">
        {shown.title}
      </p>
      <ActivityCard activity={shown} viewerId={viewerId} now={now} picked>
        <JoinButton
          key={shown.id}
          activity={shown}
          viewerId={viewerId}
          standing={standing}
          now={now}
          onChange={(change) => onChange(shown.id, change)}
        />
      </ActivityCard>
    </section>
  );
}
