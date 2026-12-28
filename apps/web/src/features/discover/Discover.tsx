"use client";

import {
  IconExclamationCircle,
  IconMapPin,
  IconRefresh,
} from "@tabler/icons-react";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useTransition,
} from "react";
import { answerOf } from "@/shared/answer";
import { nameOf, type NearbyPage, type SearchPlace } from "@/shared/nearby";
import { useNow } from "@/shared/now";
import { Button } from "@/shared/ui/Button";
import { LoadingSkeleton } from "@/shared/ui/LoadingSkeleton";
import { EmptyState, ErrorState } from "@/shared/ui/StateMessage";
import { findActivities } from "./actions";
import { placeChosenBy, rememberPlace } from "./chosenPlace";
import styles from "./Discover.module.css";
import { DiscoverHeader } from "./DiscoverHeader";
import { LocationPicker } from "./LocationPicker";
import { Results } from "./Results";
import { useView } from "./view";

/** What a search near a place found, or why it failed. */
type Found = { place: SearchPlace; page: NearbyPage; searchedAt: number };
type Answer = Found | { place: SearchPlace; failure: string };

/**
 * What's on near a place, as a feed (S09) or a list (S13). The place is where the person's
 * connection is until they choose another (FR-ACT-02).
 */
export function Discover({
  viewerId,
  start,
}: {
  viewerId: string;
  /** What the server found near the person's connection, or null when that isn't known. */
  start: Found | null;
}) {
  const now = useNow(start?.searchedAt ?? 0);
  const view = useView();
  const heading = useRef<HTMLHeadingElement>(null);
  const [chosen, setChosen] = useState(() => placeChosenBy(viewerId));
  const [latest, setLatest] = useState<Answer | null>(null);
  const [, startSearch] = useTransition();
  const [choosing, setChoosing] = useState(false);
  const place = chosen ?? start?.place;
  // An answer about the place chosen before is no answer about this one.
  const latestHere = latest?.place === chosen ? latest : null;
  const answer = chosen ? latestHere : start;

  const search = (near: SearchPlace) =>
    startSearch(async () => {
      const result = await answerOf(
        findActivities({ centre: near.centre, after: null }),
      );
      setLatest(
        result.ok
          ? { place: near, page: result.data, searchedAt: Date.now() }
          : { place: near, failure: result.message },
      );
    });

  // Back on Discover, the server has searched near the connection, not the place chosen before.
  const searchChosenPlace = useEffectEvent(() => {
    if (chosen) search(chosen);
  });
  useEffect(() => searchChosenPlace(), []);

  function choose(place: SearchPlace) {
    rememberPlace(viewerId, place);
    setChosen(place);
    search(place);
    // The button that opened the picker can go with the old results.
    heading.current?.focus();
  }

  function tryAgain(near: SearchPlace) {
    setLatest(null);
    search(near);
  }

  const openPicker = () => setChoosing(true);

  return (
    <div data-view={view} className={styles.discover}>
      <DiscoverHeader
        headingRef={heading}
        view={view}
        place={place}
        guessed={!chosen}
        onChangeArea={openPicker}
      />
      <p role="status" className="visually-hidden">
        {answer && "page" in answer && summaryOf(answer)}
      </p>

      {!place && (
        <div className={styles.message}>
          <EmptyState
            level={2}
            icon={<IconMapPin aria-hidden="true" />}
            title="Where are you?"
            action={<Button onClick={openPicker}>Choose a place</Button>}
          >
            Curio shows what&apos;s on near the place you choose.
          </EmptyState>
        </div>
      )}
      {place && !answer && <LoadingSkeleton />}
      {answer && "failure" in answer && (
        <div className={styles.message}>
          <ErrorState
            level={2}
            icon={<IconExclamationCircle aria-hidden="true" />}
            title="The search didn't work"
            action={
              <Button
                icon={<IconRefresh aria-hidden="true" />}
                onClick={() => tryAgain(answer.place)}
              >
                Try again
              </Button>
            }
          >
            {answer.failure}
          </ErrorState>
        </div>
      )}
      {answer && "page" in answer && (
        <Results
          key={answer.searchedAt}
          viewerId={viewerId}
          place={answer.place}
          firstPage={answer.page}
          now={now}
          view={view}
          onChangeArea={openPicker}
        />
      )}

      {choosing && (
        <LocationPicker onChoose={choose} onClose={() => setChoosing(false)} />
      )}
    </div>
  );
}

/** Such as "3 activities near Lisbon", for someone who can't see the list arrive. */
function summaryOf({ place, page }: { place: SearchPlace; page: NearbyPage }) {
  const count = page.activities.length;
  const noun = count === 1 ? "activity" : "activities";
  return `${count}${page.more ? " or more" : ""} ${noun} near ${nameOf(place)}`;
}
