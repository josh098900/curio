import type { NearbyActivity } from "@curio/contracts";
import { IconCirclePlus, IconCompass } from "@tabler/icons-react";
import { useId, useRef, useState, useTransition, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { answerOf } from "@/shared/answer";
import {
  nameOf,
  SEARCH_RADIUS_KM,
  type NearbyPage,
  type SearchPlace,
} from "@/shared/nearby";
import { daysAway } from "@/shared/times";
import { Banner } from "@/shared/ui/Banner";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/StateMessage";
import { findActivities } from "./actions";
import { ActivityCard } from "./ActivityCard";
import styles from "./ActivityList.module.css";

/** The list's groups, each with how many days from today its last day is. */
const GROUPS = [
  { name: "Today", lastDay: 0 },
  { name: "Tomorrow", lastDay: 1 },
  { name: "This week", lastDay: 6 },
  { name: "Later", lastDay: Infinity },
];

/** S13's rows, soonest first, a page at a time. */
export function ActivityList({
  viewerId,
  place,
  firstPage,
  now,
  onChangeArea,
}: {
  viewerId: string;
  place: SearchPlace;
  firstPage: NearbyPage;
  now: number;
  onChangeArea: () => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [{ activities, more }, setFound] = useState(firstPage);
  const [failure, setFailure] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const upcoming = activities.filter(
    ({ starts_at }) => Date.parse(starts_at) > now,
  );

  function showMore() {
    const { starts_at, id } = activities.at(-1)!;
    startLoading(async () => {
      const answer = await answerOf(
        findActivities({ centre: place.centre, after: { starts_at, id } }),
      );
      if (!answer.ok) return setFailure(answer.message);
      const next = answer.data;
      // Rendered at once, so there's a new row to give the focus to: the button may have gone.
      flushSync(() => {
        setFailure(null);
        setFound({ ...next, activities: [...activities, ...next.activities] });
      });
      list.current
        ?.querySelectorAll<HTMLElement>("article")
        [upcoming.length]?.focus();
    });
  }

  if (upcoming.length === 0 && !more)
    return (
      <div className={styles.empty}>
        <EmptyState
          level={2}
          icon={<IconCompass aria-hidden="true" />}
          title="Nothing on near you yet"
          action={
            <div className={styles.actions}>
              <Button variant="secondary" onClick={onChangeArea}>
                Change area
              </Button>
              <ButtonLink
                href="/create"
                icon={<IconCirclePlus aria-hidden="true" />}
              >
                Create one
              </ButtonLink>
            </div>
          }
        >
          There&apos;s nothing within {SEARCH_RADIUS_KM} km of{" "}
          <bdi>{nameOf(place)}</bdi> yet. Try a different area, or be the first
          to post.
        </EmptyState>
      </div>
    );

  return (
    <div ref={list} className={styles.list}>
      {inGroups(upcoming, now).map(({ name, activities }) => (
        <Group key={name} name={name}>
          {activities.map((activity) => (
            <li key={activity.id}>
              <ActivityCard activity={activity} viewerId={viewerId} now={now} />
            </li>
          ))}
        </Group>
      ))}
      {failure && <Banner tone="error">{failure}</Banner>}
      {more && (
        <Button variant="secondary" disabled={loading} onClick={showMore}>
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
