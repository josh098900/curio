import type { Point } from "@curio/contracts";
import { ButtonLink } from "@/shared/ui/Button";
import { onDemand } from "@/shared/ui/on-demand";
import styles from "./MeetingPointCard.module.css";

export const PlaceMap = onDemand(() => import("./PlaceMap"), {
  failure: "The map couldn't load.",
});

const directionsTo = ({ lat, lng }: Point) =>
  `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", destination: `${lat},${lng}` })}`;

/** Exactly where to meet, for the host and the people going (FR-ACT-08). */
export function MeetingPointCard({
  point,
  note,
}: {
  /** Missing once it's deleted, a day after the activity ends. */
  point: Point | null;
  /** What the host wrote for the people going. */
  note: string | null;
}) {
  if (!point)
    return (
      <p>
        The exact meeting point is deleted a day after an activity ends, so
        it&apos;s no longer here.
      </p>
    );
  return (
    <div className={styles.card}>
      <PlaceMap point={point} exact />
      {note && (
        <div className={styles.note}>
          <p>From the host</p>
          <p dir="auto">{note}</p>
        </div>
      )}
      <p>Only people going can see this.</p>
      <ButtonLink href={directionsTo(point)} newTab wide>
        Directions
      </ButtonLink>
      <p className={styles.hint}>
        Opens Google Maps in a new tab, and gives it the meeting point.
      </p>
    </div>
  );
}
