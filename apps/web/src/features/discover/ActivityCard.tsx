import type { NearbyActivity } from "@curio/contracts";
import { useId } from "react";
import { CATEGORY_NAMES } from "@/shared/categories";
import { distanceText } from "@/shared/distance";
import { clockTime, startsIn, whenOf } from "@/shared/times";
import { Avatar } from "@/shared/ui/Avatar";
import { ageRange, StatusChip, VerifiedBadge } from "@/shared/ui/Badges";
import kinds from "@/shared/ui/categories.module.css";
import styles from "./ActivityCard.module.css";

/** How long before an activity its row counts down to it. */
const SOON_MS = 3 * 60 * 60 * 1000;

/**
 * An activity as a row of S13: what someone needs to decide, with counts and age bands in place of
 * who's going, and only roughly where it is (FR-ACT-04, NFR-PRI-01).
 */
export function ActivityCard({
  activity,
  viewerId,
  now,
}: {
  activity: NearbyActivity;
  viewerId: string;
  now: number;
}) {
  const titleId = useId();
  const { title, category, starts_at, timezone, spaces_left } = activity;
  const full = activity.status === "full";
  const hosting = activity.host_id === viewerId;
  const soon = Date.parse(starts_at) - now <= SOON_MS;
  const ages = Object.keys(activity.age_bands).sort().map(ageRange);

  return (
    <article
      tabIndex={-1}
      aria-labelledby={titleId}
      className={`${styles.card} ${kinds[category]}`}
    >
      {/* Large, to find by eye; the line under the title says it in full. */}
      <p aria-hidden="true" className={styles.time}>
        {clockTime(starts_at, timezone)}
      </p>
      <div className={styles.what}>
        <h3 id={titleId} dir="auto">
          {title}
        </h3>
        <p>{whenOf(activity)}</p>
        <p>
          <bdi>{activity.area_label}</bdi>, {distanceText(activity.distance_m)}{" "}
          away
        </p>
        <Host activity={activity} hosting={hosting} />
      </div>
      <div className={styles.going}>
        <p>
          <strong>{activity.joined_count} going</strong>
        </p>
        {!full && (
          <p>
            {spaces_left} {spaces_left === 1 ? "space" : "spaces"} left
          </p>
        )}
        {ages.length > 0 && <p>Ages {ages.join(", ")}</p>}
      </div>
      <div className={styles.chips}>
        <p className={styles.kind}>{CATEGORY_NAMES[category]}</p>
        {soon && <StatusChip>{startsIn(starts_at, now)}</StatusChip>}
        {full && <StatusChip>Full</StatusChip>}
        {hosting && <StatusChip>Hosting</StatusChip>}
        {activity.has_joined && <StatusChip>Joined</StatusChip>}
      </div>
    </article>
  );
}

/** Who runs it: the hostel, when it was posted for one, or the person. */
function Host({
  activity: { host_name, host_avatar_path, host_verified, hostel_name },
  hosting,
}: {
  activity: NearbyActivity;
  hosting: boolean;
}) {
  if (hostel_name)
    return (
      <div className={styles.host}>
        <p>
          Hosted by <bdi>{hostel_name}</bdi>
        </p>
        <VerifiedBadge hostel />
      </div>
    );
  return (
    <div className={styles.host}>
      <Avatar photo={host_avatar_path} name={host_name} />
      <p>
        Hosted by <bdi>{hosting ? "you" : host_name}</bdi>
      </p>
      {host_verified && <VerifiedBadge />}
    </div>
  );
}
