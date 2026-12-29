import type { ReactNode } from "react";
import { CATEGORY_NAMES } from "@/shared/categories";
import { distanceText } from "@/shared/distance";
import { clockTime, dayText, whenOf } from "@/shared/times";
import { Avatar } from "@/shared/ui/Avatar";
import { verifiedAs } from "@/shared/ui/Badges";
import kinds from "@/shared/ui/categories.module.css";
import { Link } from "@/shared/ui/Link";
import styles from "./ActivityPoster.module.css";
import { factsOf, type ShownActivity } from "./facts";

/**
 * An activity as a poster: no picture, the time and the title set large on its kind's colour, which
 * is named too. Counts and age bands stand in for who's going, and the place is only roughly where
 * it is (FR-ACT-04, NFR-PRI-01).
 */
export function ActivityPoster({
  activity,
  titleId,
  onItsPage,
  viewerId,
  now,
  children,
}: {
  activity: ShownActivity & { distance_m?: number };
  titleId: string;
  /** Whether its title heads the page, rather than leading to it. */
  onItsPage?: boolean;
  viewerId: string;
  now: number;
  /** What goes under its host. */
  children?: ReactNode;
}) {
  const { title, category, starts_at, timezone, hostel_name, distance_m } =
    activity;
  const { spaces, ages, host, countdown, states } = factsOf(
    activity,
    viewerId,
    now,
  );
  const [clock, amOrPm] = clockTime(starts_at, timezone).split(" ");
  const Heading = onItsPage ? "h1" : "h2";

  return (
    <div className={`${styles.poster} ${kinds[category]}`}>
      <p className={styles.where}>
        {dayText(starts_at, timezone, now)} in <bdi>{activity.area_label}</bdi>
        {distance_m !== undefined && `, ${distanceText(distance_m)} away`}
      </p>
      <div className={styles.chips}>
        <p className={styles.chip}>{CATEGORY_NAMES[category]}</p>
        {countdown && <p className={styles.numbers}>{countdown}</p>}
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
      <Heading id={titleId} dir="auto" className={styles.title}>
        {onItsPage ? (
          title
        ) : (
          <Link href={`/activities/${activity.id}`} className={styles.link}>
            {title}
          </Link>
        )}
      </Heading>
      <p>{whenOf(activity)}</p>
      <div className={styles.going}>
        <p>
          <strong>{activity.joined_count} going</strong>
          {spaces && `, ${spaces}`}
        </p>
        {ages.length > 0 && (
          <p className={styles.numbers}>Ages {ages.join(", ")}</p>
        )}
      </div>
      <div className={styles.host}>
        {!hostel_name && (
          <Avatar photo={activity.host_avatar_path} name={activity.host_name} />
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
  );
}
