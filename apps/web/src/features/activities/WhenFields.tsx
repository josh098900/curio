import { useId } from "react";
import { Button } from "@/shared/ui/Button";
import { cityOf } from "@/shared/times";
import { TextField } from "@/shared/ui/fields";
import {
  timeZoneOf,
  type ActivityDraft,
  type ChangeDraft,
} from "./activityDraft";
import styles from "./ActivityForm.module.css";
import { differAt } from "./timeZones";

/**
 * When it starts and ends, and the time zone that's in: the meeting point's, unless the host chooses
 * their device's. The map's zones are rough near a border, where the device's can be the right one.
 */
export function WhenFields({
  draft,
  deviceTimeZone,
  startError,
  endError,
  onChange,
}: {
  draft: ActivityDraft;
  deviceTimeZone: string | null;
  startError?: string;
  endError?: string;
  onChange: ChangeDraft;
}) {
  const headingId = useId();
  const zoneId = useId();
  const { start, end, meetingPoint, inDeviceTime } = draft;
  const timeZone = timeZoneOf(draft, deviceTimeZone);

  let source = "until you set the meeting point";
  if (meetingPoint)
    source = `taken from ${inDeviceTime ? "this device" : "the meeting point"}`;

  const otherZone = inDeviceTime ? meetingPoint?.timeZone : deviceTimeZone;
  const canSwap =
    meetingPoint &&
    otherZone &&
    timeZone &&
    [start, end].some((time) => differAt(time, timeZone, otherZone));

  return (
    <div
      role="group"
      aria-labelledby={headingId}
      aria-describedby={zoneId}
      className={styles.group}
    >
      <h2 id={headingId}>When</h2>
      <TextField
        label="Starts"
        type="datetime-local"
        value={start}
        onChange={(event) => onChange({ start: event.target.value })}
        error={startError}
      />
      <TextField
        label="Ends"
        type="datetime-local"
        value={end}
        onChange={(event) => onChange({ end: event.target.value })}
        error={endError}
      />
      <div className={styles.zone}>
        <p id={zoneId} role="status" className={styles.quiet}>
          {timeZone && `${cityOf(timeZone)} time, ${source}`}
        </p>
        {canSwap && (
          <Button
            variant="text"
            onClick={() => onChange({ inDeviceTime: !inDeviceTime })}
          >
            Use {cityOf(otherZone)} time instead
          </Button>
        )}
      </div>
    </div>
  );
}
