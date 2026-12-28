import type { NearbyActivity } from "@curio/contracts";
import { useId, type ReactNode } from "react";
import { daysAway } from "@/shared/times";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import { ActivityCard } from "./ActivityCard";
import styles from "./ActivityList.module.css";
import type { ViewProps } from "./view";

/** The list's groups, each with how many days from today its last day is. */
const GROUPS = [
  { name: "Today", lastDay: 0 },
  { name: "Tomorrow", lastDay: 1 },
  { name: "This week", lastDay: 6 },
  { name: "Later", lastDay: Infinity },
];

/** S13: what's on, a row each, under the day it's on. */
export function ActivityList({
  activities,
  more,
  loading,
  failure,
  loadMore,
  viewerId,
  now,
  picked = [],
}: ViewProps & {
  /** The ids of the activities picked out, as those at a pin beside the map. */
  picked?: string[];
}) {
  return (
    <div className={styles.list}>
      {inGroups(activities, now).map(({ name, activities }) => (
        <Group key={name} name={name}>
          {activities.map((activity) => (
            <li key={activity.id}>
              <ActivityCard
                activity={activity}
                viewerId={viewerId}
                now={now}
                picked={picked.includes(activity.id)}
              />
            </li>
          ))}
        </Group>
      ))}
      {failure && <Banner tone="error">{failure}</Banner>}
      {more && (
        <Button
          variant="secondary"
          disabled={loading}
          // The button may go with the last page, so the focus always moves on.
          onClick={() => loadMore(() => true)}
        >
          {loading ? "Loading…" : "Show more"}
        </Button>
      )}
    </div>
  );
}

function Group({ name, children }: { name: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={styles.group}>
      <h2 id={headingId}>{name}</h2>
      <ul>{children}</ul>
    </section>
  );
}

/** The activities under each group they fall in, by the calendar where each one is. */
function inGroups(activities: NearbyActivity[], now: number) {
  const groupOf = ({ starts_at, timezone }: NearbyActivity) => {
    const days = daysAway(starts_at, timezone, now);
    return GROUPS.find(({ lastDay }) => days <= lastDay)!.name;
  };
  return GROUPS.map(({ name }) => ({
    name,
    activities: activities.filter((activity) => groupOf(activity) === name),
  })).filter(({ activities }) => activities.length > 0);
}
