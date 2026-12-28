import type { NearbyActivity } from "@curio/contracts";
import { IconLock } from "@tabler/icons-react";
import { useId, type ReactNode } from "react";
import { CATEGORY_NAMES } from "@/shared/categories";
import { distanceText } from "@/shared/distance";
import { clockTime, dayText, whenOf } from "@/shared/times";
import { Avatar } from "@/shared/ui/Avatar";
import { verifiedAs } from "@/shared/ui/Badges";
import kinds from "@/shared/ui/categories.module.css";
import { factsOf } from "./facts";
import styles from "./FeedCard.module.css";

/**
 * An activity as a poster that fills the feed: no picture, the time and the title set large on its
 * kind's colour, which is named too. Counts and age bands stand in for who's going, and the place is
 * only roughly where it is (FR-ACT-04, NFR-PRI-01).
 */
export function FeedCard({
  activity,
  viewerId,
  now,
  position,
  setSize,
  children,
}: {
  activity: NearbyActivity;
  viewerId: string;
  now: number;
  /** Its place in the feed, from 1. */
  position: number;
  /** How many there are, or -1 while that isn't known. */
  setSize: number;
  /** The buttons that move between cards. */
  children: ReactNode;
}) {
  const titleId = useId();
  const { title, category, starts_at, timezone, hostel_name } = activity;
  const { full, spaces, ages, host, states } = factsOf(activity, viewerId, now);
  const [clock, amOrPm] = clockTime(starts_at, timezone).split(" ");

  return (
    <article
      tabIndex={-1}
      aria-labelledby={titleId}
      aria-posinset={position}
      aria-setsize={setSize}
      data-card
      className={`${styles.card} ${kinds[category]}`}
    >
      <p className={styles.where}>
        {dayText(starts_at, timezone, now)} in <bdi>{activity.area_label}</bdi>,{" "}
        {distanceText(activity.distance_m)} away
      </p>
      <div className={styles.chips}>
        <p className={styles.chip}>{CATEGORY_NAMES[category]}</p>
        {states.map((state) => (
          <p key={state} className={styles.chip}>
            {state}
          </p>
        ))}
      </div>
      {/* Large, to find by eye; the line under the title says it in full. */}
      <p aria-hidden="true" className={styles.time}>
        {clock}
        <span>{amOrPm}</span>
      </p>
      <h2 id={titleId} dir="auto" className={styles.title}>
        {title}
      </h2>
      <p>{whenOf(activity)}</p>
      <div className={styles.going}>
        <p>
          <strong>{activity.joined_count} going</strong>
          {!full && `, ${spaces}`}
        </p>
        {full && (
          <p className={styles.full}>
            <IconLock aria-hidden="true" />
            Full
          </p>
        )}
        {ages.length > 0 && (
          <p className={styles.ages}>Ages {ages.join(", ")}</p>
        )}
      </div>
      <div className={styles.foot}>
        <div className={styles.host}>
          {!hostel_name && (
            <Avatar
              photo={activity.host_avatar_path}
              name={activity.host_name}
            />
          )}
          <p>
            Hosted by <bdi>{host}</bdi>
          </p>
          {(hostel_name || activity.host_verified) && (
            <p className={styles.chip}>{verifiedAs(hostel_name !== null)}</p>
          )}
        </div>
        {children}
      </div>
      {position === 1 && (
        <p className={styles.keys}>
          Page Up and Page Down move between activities
        </p>
      )}
    </article>
  );
}
