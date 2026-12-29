import {
  IconAdjustmentsHorizontal,
  IconCirclePlus,
  IconCompass,
} from "@tabler/icons-react";
import { useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { answerOf } from "@/shared/answer";
import { countFilters, writeFilters, type Filters } from "@/shared/filters";
import { nameOf, type NearbyPage, type SearchPlace } from "@/shared/nearby";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/StateMessage";
import type { Standing } from "@/shared/ui/VerifyFirst";
import { findActivities } from "./actions";
import { ActivityFeed } from "./ActivityFeed";
import { ActivityList } from "./ActivityList";
import { ActivityMap } from "./ActivityMap";
import type { AttendanceChange } from "./facts";
import styles from "./Results.module.css";
import type { View, ViewProps } from "./view";

/** What a search found, a page at a time, as the feed, the map or the list: the same activities in all. */
export function Results({
  viewerId,
  standing,
  place,
  guessed,
  filters,
  firstPage,
  now,
  view,
  onChangeArea,
  onClearFilters,
}: {
  viewerId: string;
  standing: Standing;
  place: SearchPlace;
  /** Whether the place is a guess from the person's connection. */
  guessed: boolean;
  filters: Filters;
  firstPage: NearbyPage;
  now: number;
  view: View | null;
  onChangeArea: () => void;
  onClearFilters: () => void;
}) {
  const results = useRef<HTMLDivElement>(null);
  const [{ activities, more }, setFound] = useState(firstPage);
  const [failure, setFailure] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const upcoming = activities.filter(
    ({ starts_at }) => Date.parse(starts_at) > now,
  );

  function loadMore(isWaiting: () => boolean) {
    const { starts_at, id } = activities.at(-1)!;
    startLoading(async () => {
      const answer = await answerOf(
        findActivities({
          centre: place.centre,
          filters: writeFilters(filters),
          after: { starts_at, id },
        }),
      );
      if (!answer.ok) return setFailure(answer.message);
      const next = answer.data;
      const waiting = isWaiting();
      // Rendered at once, so there's something new to give the focus to.
      flushSync(() => {
        setFailure(null);
        setFound((found) => ({
          ...next,
          activities: [...found.activities, ...next.activities],
        }));
      });
      if (waiting)
        results.current
          ?.querySelectorAll<HTMLElement>("article")
          [upcoming.length]?.focus();
    });
  }

  const update = (id: string, change: AttendanceChange) =>
    setFound((found) => ({
      ...found,
      activities: found.activities.map((activity) =>
        activity.id === id ? { ...activity, ...change } : activity,
      ),
    }));

  const changeArea = (
    <Button variant="secondary" onClick={onChangeArea}>
      Change area
    </Button>
  );
  const nextSteps = (
    <div className={styles.actions}>
      {changeArea}
      <ButtonLink href="/create" icon={<IconCirclePlus aria-hidden="true" />}>
        Create one
      </ButtonLink>
    </div>
  );

  if (upcoming.length === 0 && !more)
    return (
      <div className={styles.empty}>
        {countFilters(filters) > 0 ? (
          <EmptyState
            level={2}
            icon={<IconAdjustmentsHorizontal aria-hidden="true" />}
            title="Nothing matches your filters"
            action={
              <div className={styles.actions}>
                {changeArea}
                <Button onClick={onClearFilters}>Clear filters</Button>
              </div>
            }
          >
            There&apos;s nothing like that within {filters.distanceKm} km of{" "}
            <bdi>{nameOf(place)}</bdi> yet. Try fewer filters or a different
            area.
          </EmptyState>
        ) : (
          <EmptyState
            level={2}
            icon={<IconCompass aria-hidden="true" />}
            title="Nothing on near you yet"
            action={nextSteps}
          >
            There&apos;s nothing within {filters.distanceKm} km of{" "}
            <bdi>{nameOf(place)}</bdi> yet. Try a different area, or be the
            first to post.
          </EmptyState>
        )}
      </div>
    );

  const shown: ViewProps = {
    activities: upcoming,
    more,
    loading,
    failure,
    loadMore,
    viewerId,
    standing,
    now,
    onChange: update,
  };
  return (
    <div ref={results} className={view ? styles.one : styles.either}>
      {(view === "feed" || !view) && (
        <ActivityFeed
          {...shown}
          place={place}
          filters={filters}
          nextSteps={nextSteps}
        />
      )}
      {view === "map" && (
        <ActivityMap {...shown} place={place} guessed={guessed} />
      )}
      {(view === "list" || !view) && <ActivityList {...shown} />}
    </div>
  );
}
