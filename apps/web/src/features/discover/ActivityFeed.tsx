import { IconChevronDown, IconChevronUp } from "@tabler/icons-react";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import { countFilters, type Filters } from "@/shared/filters";
import { nameOf, type SearchPlace } from "@/shared/nearby";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import { LoadingSkeleton } from "@/shared/ui/LoadingSkeleton";
import styles from "./ActivityFeed.module.css";
import { FeedCard } from "./FeedCard";
import { JoinButton } from "./JoinButton";
import { cardLeftBy, rememberCard } from "./memory";
import type { ViewProps } from "./view";

const STEPS: Record<string, number> = { PageDown: 1, PageUp: -1 };

/**
 * S09: one activity at a time, soonest first, each filling the space under the header. It follows
 * the WAI-ARIA feed pattern on the browser's own scroll snapping, and nothing moves by itself.
 */
export function ActivityFeed({
  activities,
  more,
  loading,
  failure,
  loadMore,
  viewerId,
  standing,
  now,
  onChange,
  place,
  filters,
  nextSteps,
}: ViewProps & {
  place: SearchPlace;
  filters: Filters;
  /** What to do at the end, once there are no more. */
  nextSteps: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const last = useRef<HTMLDivElement>(null);

  const cards = () => [
    ...scroller.current!.querySelectorAll<HTMLElement>("[data-card]"),
  ];

  function goTo(position: number) {
    const card = cards()[position];
    card?.focus({ preventScroll: true });
    card?.scrollIntoView();
  }

  /** The place in the feed of the card on screen, which scrolling may have left without the focus. */
  function onScreen() {
    const { top, height } = scroller.current!.getBoundingClientRect();
    return cards().findIndex(
      (card) => card.getBoundingClientRect().bottom > top + height / 2,
    );
  }

  // Someone who comes back, as from an activity's page, finds the card they left.
  const returnToCard = useEffectEvent(() => {
    const id = cardLeftBy(viewerId, place, filters);
    const position = activities.findIndex((activity) => activity.id === id);
    if (position > 0) cards()[position].scrollIntoView({ behavior: "instant" });
  });
  const leaveCard = useEffectEvent(() =>
    rememberCard(viewerId, place, filters, activities[onScreen()]?.id),
  );
  useLayoutEffect(() => {
    returnToCard();
    return () => leaveCard();
  }, []);

  // Loads while there are still three cards to go.
  const loadAhead = useEffectEvent(() =>
    loadMore(() => last.current!.contains(document.activeElement)),
  );
  useEffect(() => {
    if (!more || loading || failure) return;
    const endWatcher = new IntersectionObserver(
      (entries) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) loadAhead();
      },
      { root: scroller.current, rootMargin: "0px 0px 300%" },
    );
    endWatcher.observe(last.current!);
    return () => endWatcher.disconnect();
  }, [activities.length, more, loading, failure]);

  // Wherever the focus is, since the feed is what these keys would scroll.
  const stepWithKeys = useEffectEvent((event: KeyboardEvent) => {
    const step = STEPS[event.key];
    if (!step || event.ctrlKey || document.querySelector("dialog[open]"))
      return;
    event.preventDefault();
    goTo(onScreen() + step);
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => stepWithKeys(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const end = `That's everything near ${nameOf(place)}`;

  return (
    <div ref={scroller} data-fills className={styles.scroller}>
      <div
        role="feed"
        aria-label={`Activities near ${nameOf(place)}`}
        aria-busy={loading}
      >
        {activities.map((activity, position) => (
          <FeedCard
            key={activity.id}
            activity={activity}
            viewerId={viewerId}
            now={now}
            position={position + 1}
            setSize={more ? -1 : activities.length}
          >
            <div className={styles.moves}>
              <JoinButton
                activity={activity}
                viewerId={viewerId}
                standing={standing}
                now={now}
                onChange={(change) => onChange(activity.id, change)}
              />
              <MoveButton
                to="Previous"
                onClick={position > 0 ? () => goTo(position - 1) : undefined}
              />
              <MoveButton to="Next" onClick={() => goTo(position + 1)} />
            </div>
          </FeedCard>
        ))}
      </div>
      {/* It isn't an activity, so it's outside the feed. A new one follows each page: browsers snap
          back to the card they were on, and would follow this one to the end. */}
      <div
        key={more ? activities.length : "end"}
        ref={last}
        role="group"
        aria-label={more ? "More activities" : end}
        tabIndex={-1}
        data-card
        className={styles.last}
      >
        {failure ? (
          <>
            <Banner tone="error">{failure}</Banner>
            <Button disabled={loading} onClick={() => loadMore(() => true)}>
              Try again
            </Button>
          </>
        ) : more ? (
          <div className={styles.loading}>
            <LoadingSkeleton />
          </div>
        ) : (
          <>
            <h2>{end}</h2>
            <p>
              You&apos;ve seen every activity within {filters.distanceKm} km
              {countFilters(filters) > 0 && " that matches your filters"}.
              There&apos;s no algorithm here, so the feed stops when it runs
              out.
            </p>
            {nextSteps}
          </>
        )}
        {activities.length > 0 && (
          <MoveButton
            to="Previous"
            onClick={() => goTo(activities.length - 1)}
          />
        )}
      </div>
    </div>
  );
}

/** For people who don't swipe. */
function MoveButton({
  to,
  onClick,
}: {
  to: "Previous" | "Next";
  /** Missing where there's nowhere to go. */
  onClick: (() => void) | undefined;
}) {
  const Icon = to === "Next" ? IconChevronDown : IconChevronUp;
  return (
    <button
      type="button"
      aria-label={to}
      className={styles.move}
      disabled={!onClick}
      onClick={onClick}
    >
      <Icon aria-hidden="true" />
      <span>{to}</span>
    </button>
  );
}
