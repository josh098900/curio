"use client";

import {
  IconExclamationCircle,
  IconMapPin,
  IconRefresh,
} from "@tabler/icons-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { answerOf } from "@/shared/answer";
import { isUpToDate } from "@/shared/changes";
import {
  NO_FILTERS,
  readFilters,
  writeFilters,
  type Filters,
} from "@/shared/filters";
import { nameOf, type NearbyPage, type SearchPlace } from "@/shared/nearby";
import { useNow } from "@/shared/now";
import { Button } from "@/shared/ui/Button";
import { LoadingSkeleton } from "@/shared/ui/LoadingSkeleton";
import { EmptyState, ErrorState } from "@/shared/ui/StateMessage";
import type { Standing } from "@/shared/ui/VerifyFirst";
import { findActivities } from "./actions";
import { placeChosenBy, rememberPlace } from "./memory";
import styles from "./Discover.module.css";
import { DiscoverHeader } from "./DiscoverHeader";
import { countText } from "./facts";
import { FilterSheet } from "./FilterSheet";
import { LocationPicker } from "./LocationPicker";
import { Results } from "./Results";
import { showWith, useView } from "./view";

/** What a search near a place found, or why it failed, with the filters as the address has them. */
type Search = { place: SearchPlace; filters: string };
type Found = Search & { page: NearbyPage; searchedAt: number };
type Answer = Found | (Search & { failure: string });

/**
 * What's on near a place, as a feed (S09), a map (S11) or a list (S13). The place is where the
 * person's connection is until they choose another (FR-ACT-02), and the address has the filters
 * (FR-ACT-03).
 */
export function Discover({
  viewerId,
  standing,
  start,
}: {
  viewerId: string;
  standing: Standing;
  /** What the server found near the person's connection, or null when that isn't known. */
  start: Found | null;
}) {
  const now = useNow(start?.searchedAt ?? 0);
  const view = useView();
  const filters = readFilters(useSearchParams());
  const written = writeFilters(filters);
  const heading = useRef<HTMLHeadingElement>(null);
  const [chosen, setChosen] = useState(() => placeChosenBy(viewerId));
  const [latest, setLatest] = useState<Answer | null>(() =>
    start && isUpToDate(start.searchedAt) ? start : null,
  );
  const [lastStart, setLastStart] = useState(start);
  const [, startSearch] = useTransition();
  const [open, setOpen] = useState<"places" | "filters" | null>(null);
  const place = chosen ?? start?.place;
  // The page opened again brings a newer answer from the server.
  if (start !== lastStart) {
    setLastStart(start);
    setLatest(start);
  }
  // An answer about another place or other filters is no answer about these.
  const answer =
    latest?.place === place && latest?.filters === written ? latest : null;

  // Every change of place or filters is searched for, Back included: what's on changes too.
  useEffect(() => {
    if (!place || answer) return;
    let stillWanted = true;
    startSearch(async () => {
      const search = { place, filters: written };
      const result = await answerOf(
        findActivities({
          centre: place.centre,
          filters: written,
          after: null,
        }),
      );
      if (!stillWanted) return;
      setLatest(
        result.ok
          ? { ...search, page: result.data, searchedAt: Date.now() }
          : { ...search, failure: result.message },
      );
    });
    return () => {
      stillWanted = false;
    };
  }, [place, written, answer]);

  function choose(place: SearchPlace) {
    rememberPlace(viewerId, place);
    setChosen(place);
    // The button that opened the picker can go with the old results.
    heading.current?.focus();
  }

  function filterBy(wanted: Filters) {
    if (writeFilters(wanted) !== written) showWith(wanted);
  }

  function clearFilters() {
    filterBy(NO_FILTERS);
    // The button that clears them goes with them.
    heading.current?.focus();
  }

  const openPicker = () => setOpen("places");

  return (
    <div data-view={view} className={styles.discover}>
      <DiscoverHeader
        headingRef={heading}
        view={view}
        place={place}
        guessed={!chosen}
        filters={filters}
        onChangeArea={openPicker}
        onFilter={() => setOpen("filters")}
        onClear={clearFilters}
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
                onClick={() => setLatest(null)}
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
          standing={standing}
          place={answer.place}
          guessed={!chosen}
          filters={filters}
          firstPage={answer.page}
          now={now}
          view={view}
          onChangeArea={openPicker}
          onClearFilters={clearFilters}
        />
      )}

      {open === "places" && (
        <LocationPicker onChoose={choose} onClose={() => setOpen(null)} />
      )}
      {open === "filters" && (
        <FilterSheet
          filters={filters}
          onShow={filterBy}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

/** Such as "3 activities near Lisbon", for someone who can't see the list arrive. */
function summaryOf({ place, page }: { place: SearchPlace; page: NearbyPage }) {
  return `${countText(page.activities.length, page.more)} near ${nameOf(place)}`;
}
