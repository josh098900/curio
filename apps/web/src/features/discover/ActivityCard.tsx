import type { NearbyActivity } from "@curio/contracts";
import { useId, type ReactNode } from "react";
import { CATEGORY_NAMES } from "@/shared/categories";
import { distanceText } from "@/shared/distance";
import { clockTime, whenOf } from "@/shared/times";
import { Avatar } from "@/shared/ui/Avatar";
import { NumberChip, StatusChip, VerifiedBadge } from "@/shared/ui/Badges";
import kinds from "@/shared/ui/categories.module.css";
import cover from "@/shared/ui/Cover.module.css";
import { Link } from "@/shared/ui/Link";
import styles from "./ActivityCard.module.css";
import { factsOf } from "./facts";

/**
 * An activity as a row of S13: what someone needs to decide, with counts and age bands in place of
 * who's going, and only roughly where it is (FR-ACT-04, NFR-PRI-01).
 */
export function ActivityCard({
  activity,
  viewerId,
  now,
  picked,
  children,
}: {
  activity: NearbyActivity;
  viewerId: string;
  now: number;
  /** Whether it's at the pin pressed on the map. */
  picked: boolean;
  /** A button for it, on the map's sheet. */
  children?: ReactNode;
}) {
  const titleId = useId();
  const { title, category, hostel_name } = activity;
  const { spaces, ages, host, countdown, states } = factsOf(
    activity,
    viewerId,
    now,
  );

  return (
    <article
      tabIndex={-1}
      aria-labelledby={titleId}
      data-picked={picked || undefined}
      className={`${styles.card} ${kinds[category]}`}
    >
      {/* Large, to find by eye; the line under the title says it in full. */}
      <p aria-hidden="true" className={styles.time}>
        {clockTime(activity.starts_at, activity.timezone)}
      </p>
      <div className={styles.what}>
        <h3 id={titleId} dir="auto">
          <Link href={`/activities/${activity.id}`} className={cover.link}>
            {title}
          </Link>
        </h3>
        <p>{whenOf(activity)}</p>
        <p>
          <bdi>{activity.area_label}</bdi>, {distanceText(activity.distance_m)}{" "}
          away
        </p>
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
            <VerifiedBadge hostel={hostel_name !== null} />
          )}
        </div>
      </div>
      <div className={styles.going}>
        <p>
          <strong>{activity.joined_count} going</strong>
        </p>
        {spaces && <p>{spaces}</p>}
        {ages.length > 0 && <p>Ages {ages.join(", ")}</p>}
      </div>
      <div className={styles.chips}>
        <p className={styles.kind}>{CATEGORY_NAMES[category]}</p>
        {countdown && <NumberChip>{countdown}</NumberChip>}
        {states.map((state) => (
          <StatusChip key={state}>{state}</StatusChip>
        ))}
      </div>
      {children && <div className={styles.action}>{children}</div>}
    </article>
  );
}
