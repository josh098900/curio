import { IconAdjustmentsHorizontal, IconMapPin } from "@tabler/icons-react";
import type { RefObject } from "react";
import { countFilters, type Filters } from "@/shared/filters";
import { nameOf, type SearchPlace } from "@/shared/nearby";
import { Button } from "@/shared/ui/Button";
import styles from "./DiscoverHeader.module.css";
import { showView, VIEWS, type View } from "./view";

/** The top of Discover: which view it's in, where it's looking and what for, and changing them. */
export function DiscoverHeader({
  headingRef,
  view,
  place,
  guessed,
  filters,
  onChangeArea,
  onFilter,
  onClear,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  view: View | null;
  place: SearchPlace | undefined;
  /** Whether the place is where the person's connection seems to be, not one they chose. */
  guessed: boolean;
  filters: Filters;
  onChangeArea: () => void;
  onFilter: () => void;
  onClear: () => void;
}) {
  const count = countFilters(filters);
  return (
    <header className={styles.header}>
      <h1 ref={headingRef} tabIndex={-1}>
        Discover
      </h1>
      <div role="group" aria-label="View" className={styles.views}>
        {(Object.keys(VIEWS) as View[]).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === view}
            onClick={() => option !== view && showView(option)}
          >
            {VIEWS[option]}
          </button>
        ))}
      </div>
      {place && (
        <div className={styles.place}>
          <div>
            <p>
              Near <bdi>{nameOf(place)}</bdi>, within {filters.distanceKm} km
            </p>
            {guessed && (
              <p className={styles.quiet}>A guess from your connection</p>
            )}
          </div>
          <Button
            variant="secondary"
            icon={<IconMapPin aria-hidden="true" />}
            aria-label="Change area"
            onClick={onChangeArea}
          >
            <span className={styles.wide}>Change area</span>
            <span className={styles.short}>Area</span>
          </Button>
          <Button
            variant="secondary"
            icon={<IconAdjustmentsHorizontal aria-hidden="true" />}
            aria-label="Filters"
            onClick={onFilter}
          >
            <span className={styles.word}>Filters</span>
          </Button>
        </div>
      )}
      {count > 0 && (
        <div className={styles.filtered}>
          <p>
            {count} {count === 1 ? "filter" : "filters"}
          </p>
          <Button variant="text" aria-label="Clear filters" onClick={onClear}>
            Clear
          </Button>
        </div>
      )}
    </header>
  );
}
