import type { NearbyActivity } from "@curio/contracts";
import { useId, type ReactNode } from "react";
import { ActivityPoster } from "./ActivityPoster";
import styles from "./FeedCard.module.css";

/** An activity in the feed: its poster, filling the space the feed gives it. */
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
  /** Its buttons: joining it, and moving between cards. */
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <article
      tabIndex={-1}
      aria-labelledby={titleId}
      aria-posinset={position}
      aria-setsize={setSize}
      data-card
      className={styles.card}
    >
      <ActivityPoster
        activity={activity}
        titleId={titleId}
        viewerId={viewerId}
        now={now}
      >
        {children}
        {position === 1 && (
          <p className={styles.keys}>
            Page Up and Page Down move between activities
          </p>
        )}
      </ActivityPoster>
    </article>
  );
}
